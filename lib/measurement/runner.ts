// Runs a panel of shopping prompts against AI engines many times and turns the
// answers into rates with uncertainty. Engines are injected, so this file has
// no network access and no secrets; see services/measurement/engines.mjs.
import { observe, type Answer, type Brand, type BrandObservation } from "./detect.ts";
import { wilson, confidenceOf, type Interval, type Confidence } from "./stats.ts";

export type Engine = {
  id: string;
  label: string;
  model: string;
  method: "api";          // API answers can differ from the consumer app; always recorded
  usdPerCall: number;     // caller-supplied estimate; prices change, so never hard-coded here
  ask(prompt: string, signal: AbortSignal): Promise<Answer>;
};

export type Prompt = { id: string; text: string };

export type PanelConfig = {
  prompts: Prompt[];
  brands: Brand[];
  targetBrandId: string;
  runsPerPrompt: number;
  engines: Engine[];
  budget: { maxCalls: number; maxUsd: number };
  concurrency?: number;
};

export type Sample = {
  engineId: string; model: string; method: "api"; promptId: string; run: number; collectedAt: string;
  ok: boolean; error?: string; text?: string; citations?: string[]; observations?: BrandObservation[];
};

export type BrandRates = { brandId: string; mention: Interval; link: Interval; namedFirst: Interval };
export type EngineSummary = { engineId: string; label: string; model: string; answered: number; failed: number; confidence: Confidence; brands: BrandRates[] };
export type PanelResult = {
  startedAt: string; finishedAt: string; plannedCalls: number; spentUsd: number;
  stoppedEarly: null | "budget" | "cancelled";
  samples: Sample[]; engines: EngineSummary[]; overall: EngineSummary;
};

export class PanelConfigError extends Error {
  constructor(message: string) { super(message); this.name = "PanelConfigError"; }
}

export function estimate(config: Pick<PanelConfig, "prompts" | "runsPerPrompt" | "engines">) {
  const perEngine = config.prompts.length * config.runsPerPrompt;
  return {
    calls: perEngine * config.engines.length,
    usd: config.engines.reduce((sum, e) => sum + e.usdPerCall * perEngine, 0),
  };
}

function validate(config: PanelConfig) {
  const ids = (list: { id: string }[]) => new Set(list.map(x => x.id)).size === list.length;
  if (!config.prompts.length || config.prompts.length > 500 || !ids(config.prompts) || config.prompts.some(p => !p.text.trim() || p.text.length > 2000)) throw new PanelConfigError("Provide 1–500 prompts with unique ids.");
  if (!config.brands.length || config.brands.length > 50 || !ids(config.brands) || config.brands.some(b => !b.names.some(n => n.trim()))) throw new PanelConfigError("Provide 1–50 brands with unique ids and at least one name.");
  if (!config.brands.some(b => b.id === config.targetBrandId)) throw new PanelConfigError("targetBrandId must be one of the brands.");
  if (!Number.isInteger(config.runsPerPrompt) || config.runsPerPrompt < 1 || config.runsPerPrompt > 50) throw new PanelConfigError("runsPerPrompt must be 1–50.");
  if (!config.engines.length || !ids(config.engines) || config.engines.some(e => !(e.usdPerCall >= 0) || !Number.isFinite(e.usdPerCall))) throw new PanelConfigError("Provide engines with unique ids and a non-negative usdPerCall.");
  const { maxCalls, maxUsd } = config.budget;
  if (!Number.isInteger(maxCalls) || maxCalls < 1 || !(maxUsd >= 0) || !Number.isFinite(maxUsd)) throw new PanelConfigError("Set a budget with maxCalls ≥ 1 and maxUsd ≥ 0.");
  const plan = estimate(config);
  // Refuse up front rather than spend part of the budget on an incomplete panel.
  if (plan.calls > maxCalls || plan.usd > maxUsd + 1e-9) throw new PanelConfigError(`Panel needs ${plan.calls} calls (~US$${plan.usd.toFixed(2)}), over the budget of ${maxCalls} calls / US$${maxUsd.toFixed(2)}.`);
  return plan;
}

function summarize(label: string, engineId: string, model: string, samples: Sample[], brands: Brand[]): EngineSummary {
  const ok = samples.filter(s => s.ok && s.observations);
  const n = ok.length;
  return {
    engineId, label, model, answered: n, failed: samples.length - n, confidence: confidenceOf(n),
    brands: brands.map(b => {
      const obs = ok.map(s => s.observations!.find(o => o.brandId === b.id)!);
      return {
        brandId: b.id,
        mention: wilson(obs.filter(o => o.mentioned).length, n),
        link: wilson(obs.filter(o => o.linked).length, n),
        namedFirst: wilson(obs.filter(o => o.position === 1).length, n),
      };
    }),
  };
}

export async function runPanel(config: PanelConfig, options: { signal?: AbortSignal; now?: () => Date; timeoutMs?: number } = {}): Promise<PanelResult> {
  const plan = validate(config);
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? 90_000;
  const startedAt = now().toISOString();
  const jobs = config.engines.flatMap(engine => config.prompts.flatMap(prompt =>
    Array.from({ length: config.runsPerPrompt }, (_, run) => ({ engine, prompt, run: run + 1 }))));
  const samples: Sample[] = [];
  let spent = 0, calls = 0, next = 0;
  let stoppedEarly: PanelResult["stoppedEarly"] = null;

  const worker = async () => {
    while (next < jobs.length) {
      if (options.signal?.aborted) { stoppedEarly = "cancelled"; return; }
      const job = jobs[next++];
      // Budget is checked before each call, counting calls that are in flight.
      if (calls + 1 > config.budget.maxCalls || spent + job.engine.usdPerCall > config.budget.maxUsd + 1e-9) { stoppedEarly = "budget"; return; }
      calls++; spent += job.engine.usdPerCall;
      const base = { engineId: job.engine.id, model: job.engine.model, method: job.engine.method, promptId: job.prompt.id, run: job.run };
      const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(options.signal ? [options.signal] : [])]);
      try {
        const answer = await job.engine.ask(job.prompt.text, signal);
        const citations = (answer.citations ?? []).filter(c => typeof c === "string").slice(0, 100);
        samples.push({ ...base, collectedAt: now().toISOString(), ok: true, text: answer.text.slice(0, 50_000), citations,
          observations: observe({ text: answer.text, citations }, config.brands) });
      } catch (error) {
        // Error codes only: provider messages can echo request details.
        const code = error && typeof error === "object" && "code" in error && typeof error.code === "string" ? error.code : "ENGINE_FAILED";
        samples.push({ ...base, collectedAt: now().toISOString(), ok: false, error: code });
      }
    }
  };
  const width = Math.max(1, Math.min(config.concurrency ?? 2, 4));
  await Promise.all(Array.from({ length: width }, worker));

  const order = new Map(jobs.map((j, i) => [`${j.engine.id}|${j.prompt.id}|${j.run}`, i]));
  samples.sort((a, b) => order.get(`${a.engineId}|${a.promptId}|${a.run}`)! - order.get(`${b.engineId}|${b.promptId}|${b.run}`)!);
  return {
    startedAt, finishedAt: now().toISOString(), plannedCalls: plan.calls, spentUsd: Math.round(spent * 10000) / 10000, stoppedEarly, samples,
    engines: config.engines.map(e => summarize(e.label, e.id, e.model, samples.filter(s => s.engineId === e.id), config.brands)),
    overall: summarize("All engines", "all", "mixed", samples, config.brands),
  };
}
