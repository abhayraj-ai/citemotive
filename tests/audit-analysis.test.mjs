import { test } from "node:test";
import assert from "node:assert/strict";
import { runAnalysisJob } from "../services/audit-executor/isolated-analysis.mjs";
import { demoFixtures } from "../lib/demo-fixtures.ts";
const url = "https://after.example.com/";
const html = demoFixtures.after.html.replaceAll("flowledger.example", "after.example.com");
const resource = (text, status = 200, contentType = "text/plain") => ({ text, status, contentType });

test("isolated static home checks return only known check IDs/statuses", async () => {
  const result = await runAnalysisJob("home", { html, url, xRobotsTag: "" });
  assert.equal(result.findings.length, 8);
  assert.ok(result.findings.every(item => item.status === "pass"));
  assert.ok(result.findings.every(item => Object.keys(item).length === 2));
  assert.ok(!JSON.stringify(result).includes("invoice"));
});
test("sitemap discovery selects one eligible declaration and falls back without crawling", async () => {
  const result = await runAnalysisJob("discover", { origin: url, pageUrl: url,
    robots: resource(`Sitemap: https://other.example.com/foreign.xml\nSitemap: http://after.example.com/insecure.xml\nSitemap: ${url}first.xml\nSitemap: ${url}second.xml\n`) });
  assert.equal(result.url, url + "first.xml"); assert.equal(result.declared, true); assert.equal(result.ignored, 2);
  const fallback = await runAnalysisJob("discover", { origin: url, pageUrl: url, robots: resource("<html>not robots</html>", 200, "text/html") });
  assert.equal(fallback.url, url + "sitemap.xml"); assert.equal(fallback.declared, false);
});
test("auxiliary checks preserve missing, denied, malformed and entity-containing resources", async () => {
  const missing = await runAnalysisJob("auxiliary", { url, robots: resource("Not found", 404), sitemap: resource("Not found", 404) });
  assert.deepEqual(missing.findings.map(item => item.status), ["pass", "pass", "review"]);
  for (const sitemap of [resource("Forbidden", 403), resource("<html><urlset></urlset></html>", 200, "text/html"),
    resource('<!DOCTYPE urlset [<!ENTITY external SYSTEM "https://evil.example.com/">]><urlset>&external;</urlset>', 200, "application/xml"),
    resource("<urlset>unclosed", 200, "application/xml")]) {
    const result = await runAnalysisJob("auxiliary", { url, robots: resource("denied", 403), sitemap });
    assert.ok(result.findings.every(item => item.status === "unknown"));
    assert.ok(result.warnings.includes("sitemap_uninterpretable"));
  }
});
test("JavaScript-only content is unknown without running page scripts", async () => {
  const result = await runAnalysisJob("home", { url, xRobotsTag: "", html: '<html><body><div id="root"></div><script>throw new Error("must not execute")</script></body></html>' });
  for (const code of ["h1", "text", "product-links"]) assert.equal(result.findings.find(item => item.id === code).status, "unknown");
  assert.ok(result.warnings.includes("javascript_content_unexamined"));
});
test("deep structured data is bounded independently without losing other homepage checks", async () => {
  const deep = html.replace('</head>', `<script type="application/ld+json">${"[".repeat(65)}0${"]".repeat(65)}</script></head>`);
  const result = await runAnalysisJob("home", { html: deep, url, xRobotsTag: "" });
  assert.equal(result.findings.find(item => item.id === "schema").status, "unknown");
  assert.equal(result.findings.find(item => item.id === "title").status, "pass");
  assert.ok(result.warnings.includes("structured_data_depth_limit"));
});
test("worker input/configuration is bounded and does not accept executable tasks", async () => {
  for (const [task, input, options] of [
    ["eval", { code: "while(true){}" }, {}], ["constructor", {}, {}],
    ["home", { html: "x".repeat(1024 * 1024 + 1), url, xRobotsTag: "" }, {}],
    ["home", { html, url, xRobotsTag: "", extra: true }, {}],
    ["home", { html, url, xRobotsTag: "" }, { timeoutMs: 2001 }],
    ["home", { html, url, xRobotsTag: "" }, { workerFile: "other.mjs" }],
  ]) await assert.rejects(runAnalysisJob(task, input, options), { code: "ANALYSIS_UNAVAILABLE" });
});
test("expensive static parsing is terminated without blocking parent timers; cancellation exits too", async () => {
  const pathological = `<html><body>${"<".repeat(300000)}</body></html>`;
  let ticks = 0;
  const timer = setInterval(() => ticks++, 10), start = performance.now();
  try {
    await assert.rejects(runAnalysisJob("home", { html: pathological, url, xRobotsTag: "" }, { timeoutMs: 200 }), { code: "ANALYSIS_TIMEOUT" });
    assert.ok(ticks >= 2); assert.ok(performance.now() - start < 2000);
  } finally { clearInterval(timer); }
  const abort = new AbortController();
  const pending = runAnalysisJob("home", { html: pathological, url, xRobotsTag: "" }, { signal: abort.signal });
  abort.abort(); await assert.rejects(pending, { code: "ANALYSIS_CANCELLED" });
  // A terminated job does not poison a later worker.
  assert.equal((await runAnalysisJob("home", { html, url, xRobotsTag: "" })).findings.length, 8);
});
