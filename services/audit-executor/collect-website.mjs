import { createScanTransport, TransportError } from "./bounded-transport.mjs";
import { destinationUrl, DestinationPolicyError } from "./destination-policy.mjs";
import { runAnalysisJob } from "./isolated-analysis.mjs";
import { homeCodes, auxiliaryCodes, isTextResource } from "./analysis-contract.mjs";

const warnings = {
  javascript_content_unexamined: "JavaScript-only page content was not rendered; unobserved content checks remain unknown.",
  structured_data_depth_limit: "Structured data exceeded the 64-level nesting limit; that check remains unknown.",
  robots_uninterpretable: "Robots rules could not be interpreted; crawler permissions remain unknown.",
  sitemap_uninterpretable: "The sitemap was unavailable or not interpretable by the limited static XML check.",
};
export class CollectionError extends Error {
  constructor(code) { super("A useful website audit could not be completed."); this.name = "CollectionError"; this.code = code; }
}
const empty = () => ({ status: null, text: "", contentType: "" });
const forAnalysis = response => response ? { status: response.status, text: response.text, contentType: response.headers.contentType } : empty();

// Internal-only collection. No HTTP service, persistence or production route.
export async function collectWebsite(input, config = {}) {
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(key => !["signal", "scanMs", "requestMs", "parseMs"].includes(key))) throw new CollectionError("AUDIT_UNAVAILABLE");
  const { signal, scanMs = 20000, requestMs = 5000, parseMs = 2000 } = config;
  if (!Number.isInteger(scanMs) || scanMs < 1 || scanMs > 20000 ||
      !Number.isInteger(requestMs) || requestMs < 1 || requestMs > 5000 ||
      !Number.isInteger(parseMs) || parseMs < 1 || parseMs > 2000 ||
      (signal !== undefined && !(signal instanceof AbortSignal))) throw new CollectionError("AUDIT_UNAVAILABLE");
  const origin = destinationUrl(input);
  if (origin.pathname !== "/" || origin.search) throw new DestinationPolicyError();
  const start = performance.now(), end = start + scanMs;
  const controller = new AbortController();
  const cancel = () => controller.abort(new TransportError("AUDIT_CANCELLED"));
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(() => controller.abort(new TransportError("AUDIT_SCAN_TIMEOUT")), scanMs);
  const transport = createScanTransport({ signal: controller.signal, scanMs, requestMs });
  const limitations = new Set(["Static technical checks only: no JavaScript execution, AI recommendation measurement or proof of indexing.",
    "Only the homepage, its final origin's robots.txt and one sitemap are considered; linked pages and sitemap indexes are not crawled."]);
  const sources = Object.fromEntries(["homepage", "robots", "sitemap"].map(role => [role, {
    role, requestedUrl: role === "homepage" ? origin.href : null, url: null,
    httpStatus: null, observedAt: null, outcome: "not_attempted", redirects: [],
  }]));
  const findings = [...homeCodes, ...auxiliaryCodes].map(id => ({ id, status: "unknown", source: homeCodes.includes(id) ? "homepage" : id === "sitemap" ? "sitemap" : "robots" }));
  let sawTimeout = false;
  const merge = result => {
    for (const finding of result.findings) findings.find(item => item.id === finding.id).status = finding.status;
    for (const warning of result.warnings) limitations.add(warnings[warning]);
  };
  const assertCaller = () => { if (signal?.aborted) throw new CollectionError("AUDIT_CANCELLED"); };
  const remaining = () => {
    assertCaller();
    const left = Math.floor(end - performance.now());
    if (left <= 0 || controller.signal.aborted) throw new CollectionError("AUDIT_TIMEOUT");
    return left;
  };
  const analyze = async (task, data) => {
    try { return await runAnalysisJob(task, data, { signal: controller.signal, timeoutMs: Math.min(parseMs, remaining()) }); }
    catch (error) { if (["ANALYSIS_TIMEOUT", "AUDIT_TIMEOUT"].includes(error.code)) sawTimeout = true; throw error; }
  };
  const fetch = async (role, url) => {
    sources[role].requestedUrl = url;
    try {
      remaining();
      const response = await transport.fetch(url);
      Object.assign(sources[role], { url: response.url, httpStatus: response.status, observedAt: new Date().toISOString(), outcome: "fetched", redirects: response.redirects });
      return response;
    } catch (error) {
      assertCaller();
      if (error instanceof DestinationPolicyError) throw error;
      if (["AUDIT_REQUEST_TIMEOUT", "AUDIT_SCAN_TIMEOUT", "AUDIT_TIMEOUT"].includes(error.code)) sawTimeout = true;
      sources[role].outcome = "unavailable";
      limitations.add(`${role === "homepage" ? "Homepage" : role === "robots" ? "Robots file" : "Sitemap"} collection did not finish; missing evidence remains unknown.`);
      return null;
    }
  };
  try {
    const home = await fetch("homepage", origin.href);
    if (!home) throw new CollectionError(controller.signal.aborted || sawTimeout ? "AUDIT_TIMEOUT" : "AUDIT_UNAVAILABLE");
    if (isTextResource(forAnalysis(home), "home")) {
      try { merge(await analyze("home", { html: home.text, url: home.url, xRobotsTag: home.headers.xRobotsTag })); }
      catch { assertCaller(); limitations.add("Homepage static analysis did not finish; its checks remain unknown."); }
    } else limitations.add("The homepage did not return interpretable successful static HTML; its content checks remain unknown.");
    const finalOrigin = destinationUrl(home.url).origin;
    const robots = await fetch("robots", new URL("/robots.txt", finalOrigin).href);
    let sitemap = null;
    try {
      const discovered = await analyze("discover", { robots: forAnalysis(robots), origin: finalOrigin, pageUrl: home.url });
      merge(discovered);
      // Validate again in the parent before accepting a worker-selected target.
      const target = destinationUrl(discovered.url);
      if (target.origin !== finalOrigin) throw new CollectionError("AUDIT_UNAVAILABLE");
      if (discovered.ignored) limitations.add("Invalid or off-origin sitemap declarations were ignored; only the first eligible same-origin sitemap was considered.");
      sitemap = await fetch("sitemap", target.href);
    } catch (error) {
      assertCaller();
      if (error instanceof DestinationPolicyError) throw error;
      limitations.add("Sitemap selection did not finish; no further sitemap or page was fetched.");
    }
    try { merge(await analyze("auxiliary", { robots: forAnalysis(robots), sitemap: forAnalysis(sitemap), url: home.url })); }
    catch { assertCaller(); limitations.add("Some auxiliary checks did not finish; completed evidence is retained and unfinished checks remain unknown."); }
    assertCaller();
    if (!findings.some(finding => finding.status !== "unknown")) throw new CollectionError(controller.signal.aborted || sawTimeout ? "AUDIT_TIMEOUT" : "AUDIT_UNAVAILABLE");
    return {
      websiteUrl: origin.href, finalUrl: home.url, checkVersion: "bounded-technical-v1",
      checkedAt: new Date().toISOString(), status: findings.some(finding => finding.status === "unknown") ? "partial" : "complete",
      findings, sources: Object.values(sources), limitations: [...limitations], usage: transport.usage,
    };
  } finally {
    clearTimeout(timer); signal?.removeEventListener("abort", cancel);
    controller.abort(); transport.dispose();
  }
}
