import { createScanTransport, TransportError } from "./bounded-transport.mjs";
import { destinationUrl, DestinationPolicyError } from "./destination-policy.mjs";
import { runAnalysisJob } from "./isolated-analysis.mjs";
import { isTextResource } from "./analysis-contract.mjs";
import { detectPlatform, checkVersion } from "../../lib/agent-shelf/readiness.ts";

export class StoreCollectionError extends Error {
  constructor(code) { super("A useful store readiness scan could not be completed."); this.name = "StoreCollectionError"; this.code = code; }
}

const asResource = response => response ? { status: response.status, text: response.text } : { status: null, text: "" };
const asTyped = response => response ? { status: response.status, text: response.text, contentType: response.headers.contentType } : { status: null, text: "", contentType: "" };

// Internal-only Agent Shelf collection: at most eight same-origin resources
// under the "store" transport profile. No HTTP route, persistence or crawl.
// `createTransport` exists for tests; production uses the bounded transport.
export async function collectStore(input, config = {}) {
  if (!config || typeof config !== "object" || Array.isArray(config) ||
      Object.keys(config).some(key => !["signal", "scanMs", "requestMs", "parseMs", "createTransport"].includes(key))) throw new StoreCollectionError("SCAN_UNAVAILABLE");
  const { signal, scanMs = 40000, requestMs = 5000, parseMs = 2000, createTransport = createScanTransport } = config;
  if (!Number.isInteger(scanMs) || scanMs < 1 || scanMs > 40000 ||
      !Number.isInteger(requestMs) || requestMs < 1 || requestMs > 5000 ||
      !Number.isInteger(parseMs) || parseMs < 1 || parseMs > 2000 ||
      typeof createTransport !== "function" ||
      (signal !== undefined && !(signal instanceof AbortSignal))) throw new StoreCollectionError("SCAN_UNAVAILABLE");
  const start = destinationUrl(input);
  if (start.pathname !== "/" || start.search) throw new DestinationPolicyError();

  const end = performance.now() + scanMs;
  const controller = new AbortController();
  const cancel = () => controller.abort(new TransportError("AUDIT_CANCELLED"));
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(() => controller.abort(new TransportError("AUDIT_SCAN_TIMEOUT")), scanMs);
  const transport = createTransport({ signal: controller.signal, scanMs, requestMs, profile: "store" });
  const sources = [];
  const limitations = [];

  const assertCaller = () => { if (signal?.aborted) throw new StoreCollectionError("SCAN_CANCELLED"); };
  const remaining = () => {
    assertCaller();
    const left = Math.floor(end - performance.now());
    if (left <= 0 || controller.signal.aborted) throw new StoreCollectionError("SCAN_TIMEOUT");
    return left;
  };
  const analyze = (task, data) => runAnalysisJob(task, data, { signal: controller.signal, timeoutMs: Math.min(parseMs, remaining()) });
  const fetch = async (role, url) => {
    const source = { role, requestedUrl: url, url: null, httpStatus: null, observedAt: null, outcome: "not_attempted" };
    sources.push(source);
    try {
      remaining();
      const response = await transport.fetch(url);
      Object.assign(source, { url: response.url, httpStatus: response.status, observedAt: new Date().toISOString(), outcome: "fetched" });
      return response;
    } catch (error) {
      assertCaller();
      if (error instanceof DestinationPolicyError) throw error;
      source.outcome = "unavailable";
      limitations.push(`The ${role.replace("-", " ")} could not be retrieved; its checks remain unknown.`);
      return null;
    }
  };

  try {
    const home = await fetch("homepage", start.href);
    if (!home) throw new StoreCollectionError(controller.signal.aborted ? "SCAN_TIMEOUT" : "SCAN_UNAVAILABLE");
    const origin = destinationUrl(home.url).origin;
    const platform = isTextResource(asTyped(home), "home") ? detectPlatform(home.text) : "unknown";

    const robots = await fetch("robots", `${origin}/robots.txt`);
    let sitemapUrl = `${origin}/sitemap.xml`;
    try {
      const discovered = await analyze("discover", { robots: asTyped(robots), origin, pageUrl: home.url });
      const target = destinationUrl(discovered.url);
      if (target.origin === origin) sitemapUrl = target.href;
    } catch { assertCaller(); }

    let sitemap = null;
    const sitemapResponse = await fetch("sitemap", sitemapUrl);
    if (sitemapResponse && isTextResource(asTyped(sitemapResponse), "sitemap")) {
      try {
        sitemap = await analyze("store-sitemap", { sitemap: asResource(sitemapResponse), origin });
        if (sitemap.kind === "index" && sitemap.productSitemap) {
          const child = await fetch("product-sitemap", destinationUrl(sitemap.productSitemap).href);
          if (child && isTextResource(asTyped(child), "sitemap")) sitemap = await analyze("store-sitemap", { sitemap: asResource(child), origin });
        }
      } catch { assertCaller(); limitations.push("The sitemap could not be analyzed; product discovery remains unknown."); }
    }

    let catalog = null;
    if (platform === "shopify") {
      // Shopify publishes a read-only product list at this path unless the
      // store disables it. No pagination: only the first page is considered.
      const response = await fetch("catalog", `${origin}/products.json?limit=250`);
      if (response && /json/i.test(response.headers.contentType)) catalog = asResource(response);
      else limitations.push("The public Shopify catalog was not available; catalog checks were skipped.");
    }

    const pages = [];
    for (const url of sitemap?.productUrls ?? []) {
      const target = destinationUrl(url);
      if (target.origin !== origin) continue;
      const page = await fetch("product-page", target.href);
      if (!page) continue;
      if (!isTextResource(asTyped(page), "home")) { limitations.push("A product page did not return readable HTML and was skipped."); continue; }
      try { pages.push(await analyze("store-page", { html: page.text, url: page.url })); }
      catch { assertCaller(); limitations.push("A product page could not be analyzed in time and was skipped."); }
    }

    const productPath = pages[0] ? new URL(pages[0].url).pathname : "/products/";
    let report;
    try {
      report = await analyze("store-report", {
        storeUrl: start.href, platform, robots: asResource(robots), productPath, sitemap, pages,
        catalog, origin, limitations: [...new Set(limitations)].slice(0, 8),
      });
    } catch { assertCaller(); throw new StoreCollectionError(controller.signal.aborted ? "SCAN_TIMEOUT" : "SCAN_UNAVAILABLE"); }
    return { checkVersion, checkedAt: new Date().toISOString(), report, sources, usage: transport.usage };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", cancel);
    controller.abort();
    transport.dispose();
  }
}
