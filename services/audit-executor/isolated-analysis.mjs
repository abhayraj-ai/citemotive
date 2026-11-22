import { Worker } from "node:worker_threads";
import { jobSchemas, resultSchemas } from "./analysis-contract.mjs";

export class AnalysisError extends Error {
  constructor(code) {
    super(code === "ANALYSIS_TIMEOUT" ? "Static analysis exceeded its deadline." :
      code === "ANALYSIS_CANCELLED" ? "Static analysis was cancelled." : "Static analysis was unavailable.");
    this.name = "AnalysisError"; this.code = code;
  }
}

export async function runAnalysisJob(task, input, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options) ||
      Object.keys(options).some(key => !["signal", "timeoutMs"].includes(key))) throw new AnalysisError("ANALYSIS_UNAVAILABLE");
  const { signal, timeoutMs = 2000 } = options;
  if (!(task in jobSchemas) || !Object.hasOwn(jobSchemas, task) ||
      !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2000 ||
      (signal !== undefined && !(signal instanceof AbortSignal))) throw new AnalysisError("ANALYSIS_UNAVAILABLE");
  const parsed = jobSchemas[task].safeParse(input);
  if (!parsed.success) throw new AnalysisError("ANALYSIS_UNAVAILABLE");
  if (signal?.aborted) throw new AnalysisError("ANALYSIS_CANCELLED");
  const end = performance.now() + timeoutMs;
  let worker, timer, abort;
  try {
    worker = new Worker(new URL("./analysis-worker.mjs", import.meta.url), {
      workerData: { task, input: parsed.data },
      execArgv: ["--experimental-strip-types"], env: {},
      resourceLimits: { maxOldGenerationSizeMb: 48, maxYoungGenerationSizeMb: 8, stackSizeMb: 2 },
      stdout: true, stderr: true,
    });
    // The worker has no logging path; do not forward source-derived diagnostics.
    worker.stdout.resume(); worker.stderr.resume();
    const result = await new Promise((resolve, reject) => {
      abort = () => reject(new AnalysisError("ANALYSIS_CANCELLED"));
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      timer = setTimeout(() => reject(new AnalysisError("ANALYSIS_TIMEOUT")), Math.max(1, Math.ceil(end - performance.now())));
      worker.once("error", () => reject(new AnalysisError("ANALYSIS_UNAVAILABLE")));
      worker.once("exit", () => reject(new AnalysisError("ANALYSIS_UNAVAILABLE")));
      worker.once("messageerror", () => reject(new AnalysisError("ANALYSIS_UNAVAILABLE")));
      worker.once("message", message => {
        if (performance.now() >= end) { reject(new AnalysisError("ANALYSIS_TIMEOUT")); return; }
        const checked = resultSchemas[task].safeParse(message);
        if (checked.success) resolve(checked.data); else reject(new AnalysisError("ANALYSIS_UNAVAILABLE"));
      });
    });
    if (signal?.aborted) throw new AnalysisError("ANALYSIS_CANCELLED");
    return result;
  } catch (error) {
    if (error instanceof AnalysisError) throw error;
    throw new AnalysisError("ANALYSIS_UNAVAILABLE");
  } finally {
    clearTimeout(timer);
    if (abort) signal?.removeEventListener("abort", abort);
    // Await actual worker exit, including after an infinite/expensive JS parse.
    if (worker) await worker.terminate();
  }
}
