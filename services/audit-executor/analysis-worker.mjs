import { parentPort, workerData } from "node:worker_threads";
import { analyzeHtml, stripHtml, attrs } from "../../lib/audit-core.ts";
import { destinationUrl } from "./destination-policy.mjs";
import { jobSchemas, resultSchemas, homeCodes, auxiliaryCodes, isTextResource } from "./analysis-contract.mjs";
import { parseSitemap, extractProducts, analyzeCatalog, composeReport } from "../../lib/agent-shelf/readiness.ts";

// Trusted static code over text only. No eval, browser, XML resolver or fetch.
const { task } = workerData;
const input = jobSchemas[task].parse(workerData.input);
let result;
const unavailable = { status: null, text: "" };
function exceedsJsonDepth(text) {
  let depth = 0, quoted = false, escaped = false;
  for (const char of text) {
    if (quoted) {
      if (escaped) escaped = false;
      else if (char === "\\") escaped = true;
      else if (char === '"') quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === "{" || char === "[") { if (++depth > 64) return true; }
    else if (char === "}" || char === "]") depth--;
  }
  return false;
}
if (task === "store-sitemap") {
  result = parseSitemap(input.sitemap, destinationUrl(input.origin).origin);
} else if (task === "store-page") {
  // JSON-LD nesting beyond 64 levels is skipped by the extractor's own guard.
  result = extractProducts(input.html, input.url);
} else if (task === "store-report") {
  const origin = destinationUrl(input.origin).origin;
  const robots = isTextResource({ ...input.robots, contentType: "" }, "robots") ? input.robots : { status: null, text: "" };
  result = composeReport({ ...input, robots, catalog: input.catalog ? analyzeCatalog(input.catalog, origin) : null });
} else if (task === "home") {
  let depthLimited = false;
  const boundedHtml = input.html.replace(/<script\b([^>]*)>([^]*?)<\/script>/gi, (full, attributes, body) => {
    if (attrs(attributes).type === "application/ld+json" && exceedsJsonDepth(body)) {
      depthLimited = true;
      return '<script type="application/ld+json">null</script>';
    }
    return full;
  });
  const findings = analyzeHtml(boundedHtml, unavailable, unavailable, input.url, input.xRobotsTag)
    .filter(item => homeCodes.includes(item.id)).map(({ id, status }) => ({ id, status }));
  const warnings = [];
  if (depthLimited) {
    findings.find(item => item.id === "schema").status = "unknown";
    warnings.push("structured_data_depth_limit");
  }
  const body = input.html.match(/<body\b[^>]*>([^]*?)<\/body>/i)?.[1] ?? input.html;
  if (/<script\b/i.test(body) && !stripHtml(body).trim()) {
    for (const item of findings) if (["h1", "text", "product-links"].includes(item.id)) item.status = "unknown";
    warnings.push("javascript_content_unexamined");
  }
  result = { findings, warnings };
} else if (task === "discover") {
  const base = destinationUrl(input.origin).origin;
  let selected, ignored = 0;
  if (isTextResource(input.robots, "robots") && input.robots.status !== 404) {
    for (const line of input.robots.text.split(/\r?\n/)) {
      const match = /^\s*sitemap\s*:\s*(.*?)\s*(?:#.*)?$/i.exec(line);
      if (!match) continue;
      try {
        // Require an absolute, same-final-origin HTTPS declaration; no relative
        // declarations, off-origin sitemap expansion or arbitrary callbacks.
        const candidate = destinationUrl(match[1]);
        if (candidate.origin !== base) throw new Error("Different origin");
        selected = candidate.href;
        break;
      } catch { ignored++; }
    }
  }
  const readable = isTextResource(input.robots, "robots");
  const findings = analyzeHtml("", readable ? input.robots : unavailable, unavailable, input.pageUrl)
    .filter(item => ["oai-searchbot", "googlebot"].includes(item.id)).map(({ id, status }) => ({ id, status }));
  result = { url: selected ?? new URL("/sitemap.xml", base).href, declared: !!selected, ignored,
    findings, warnings: readable ? [] : ["robots_uninterpretable"] };
} else {
  const warnings = [];
  let robots = input.robots, sitemap = input.sitemap;
  if (!isTextResource(robots, "robots")) { robots = unavailable; warnings.push("robots_uninterpretable"); }
  const xml = sitemap.text.trim();
  // A deliberately limited root/closing-tag heuristic, not full XML validation.
  // Reject declarations that would need DTD/entity processing. Never resolve any.
  const root = /^(?:<\?xml\b[^?]*\?>\s*)?<((?:[\w-]+:)?(?:urlset|sitemapindex))(?=\s|>)/i.exec(xml);
  const recognizable = root && new RegExp(`</${root[1]}>\\s*$`, "i").test(xml);
  if (!isTextResource(sitemap, "sitemap") || (sitemap.status !== 404 &&
      (!recognizable || /<!DOCTYPE|<!ENTITY/i.test(xml)))) {
    sitemap = unavailable; warnings.push("sitemap_uninterpretable");
  }
  result = { findings: analyzeHtml("", robots, sitemap, input.url)
    .filter(item => auxiliaryCodes.includes(item.id)).map(({ id, status }) => ({ id, status })), warnings };
}
parentPort.postMessage(resultSchemas[task].parse(result));
