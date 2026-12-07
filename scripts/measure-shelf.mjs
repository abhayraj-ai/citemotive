#!/usr/bin/env node
// Measure how often AI engines name and link a brand for a panel of shopping
// prompts, with 95% ranges. Spends money on API calls, so it shows the plan
// and stops unless --yes is passed.
//   node --experimental-strip-types scripts/measure-shelf.mjs panel.json          # plan only
//   node --experimental-strip-types scripts/measure-shelf.mjs panel.json --yes    # run
// Keys: OPENAI_API_KEY, PERPLEXITY_API_KEY, GEMINI_API_KEY (engines without a key are skipped).
// Results are written to outputs/ (git-ignored), including every raw answer.
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { createEngines } from "../services/measurement/engines.mjs";
import { estimate, runPanel } from "../lib/measurement/runner.ts";
import { formatInterval, clearlyDifferent } from "../lib/measurement/stats.ts";

const [path, flag] = process.argv.slice(2);
if (!path || (flag && flag !== "--yes")) { console.error("Usage: measure-shelf.mjs <panel.json> [--yes]"); process.exit(2); }
const config = JSON.parse(await readFile(path, "utf8"));
const placeholder = (config.engines ?? []).filter(e => e.model === "SET-MODEL-NAME").map(e => e.id);
if (placeholder.length) { console.error(`Set a real model name for: ${placeholder.join(", ")} (check each provider's model list and pricing).`); process.exit(2); }
const { engines, skipped } = createEngines(config.engines);
for (const s of skipped) console.log(`Skipping ${s.id}: ${s.reason}`);
if (!engines.length) { console.error("No engines available. Set at least one API key."); process.exit(1); }
const panel = { ...config, engines };
const plan = estimate(panel);
console.log(`Plan: ${config.prompts.length} prompts × ${config.runsPerPrompt} runs × ${engines.length} engines = ${plan.calls} calls, ~US$${plan.usd.toFixed(2)} (budget ${config.budget.maxCalls} calls / US$${config.budget.maxUsd}).`);
if (flag !== "--yes") { console.log("Nothing was sent. Re-run with --yes to spend."); process.exit(0); }

const result = await runPanel(panel);
await mkdir("outputs", { recursive: true });
const file = `outputs/shelf-measurement-${result.startedAt.replace(/[:.]/g, "-")}.json`;
await writeFile(file, JSON.stringify({ config: { ...config, engines: config.engines }, result }, null, 2));
const name = id => config.brands.find(b => b.id === id)?.names[0] ?? id;
for (const e of [...result.engines, result.overall]) {
  console.log(`\n${e.label}${e.model !== "mixed" ? ` (${e.model})` : ""}: ${e.answered} answers, ${e.failed} failed, ${e.confidence}`);
  for (const b of e.brands) console.log(`  ${name(b.brandId).padEnd(22)} named ${formatInterval(b.mention)}   linked ${formatInterval(b.link)}`);
  const target = e.brands.find(b => b.brandId === config.targetBrandId);
  for (const other of e.brands.filter(b => b.brandId !== config.targetBrandId))
    if (clearlyDifferent(target.mention, other.mention)) console.log(`  → ${name(config.targetBrandId)} is named ${target.mention.rate > other.mention.rate ? "more" : "less"} often than ${name(other.brandId)} (ranges do not overlap).`);
}
console.log(`\nSpent ~US$${result.spentUsd}. ${result.stoppedEarly ? `Stopped early: ${result.stoppedEarly}. ` : ""}Raw answers: ${file}`);
console.log("API answers can differ from the consumer apps. Overlapping ranges mean no difference can be claimed.");
