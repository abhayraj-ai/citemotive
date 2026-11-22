import test from "node:test";
import assert from "node:assert/strict";
import { analyzeHtml, robotPermission } from "../lib/audit-core.ts";
import { demoFixtures, demoOrigin } from "../lib/demo-fixtures.ts";
const run = v => { const f = demoFixtures[v]; return analyzeHtml(f.html, { status: 200, text: f.robots }, { status: f.sitemapStatus, text: f.sitemap }, demoOrigin); };
test("fixture improvement is calculated, not a stored outcome metric", () => {
  const before = run("before"), after = run("after");
  assert.equal(before.length, 11); assert.equal(after.length, 11);
  assert.ok(after.filter(f => f.status === "pass").length > before.filter(f => f.status === "pass").length);
  assert.equal(after.filter(f => f.status === "pass").length, 11);
  for (const id of ["oai-searchbot", "googlebot", "indexing", "title", "description", "text", "product-links", "schema", "canonical", "sitemap"]) {
    assert.equal(before.find(f => f.id === id).status, "review", id);
    assert.equal(after.find(f => f.id === id).status, "pass", id);
  }
});
test("unknown fetch evidence remains unknown", () => {
  const findings = analyzeHtml(demoFixtures.after.html, { status: null, text: "" }, { status: null, text: "" }, demoOrigin);
  for (const id of ["oai-searchbot", "googlebot", "sitemap"]) assert.equal(findings.find(f => f.id === id).status, "unknown");
});
test("specific crawler access overrides wildcard, equal-length allow wins", () => {
  assert.equal(robotPermission("User-agent: *\nDisallow: /\nUser-agent: OAI-SearchBot\nAllow: /", "OAI-SearchBot"), true);
  assert.equal(robotPermission("User-agent: *\nDisallow: /\nAllow: /", "Googlebot"), true);
});
test("fixtures are explicitly fictional and contain no observed AI metrics", () => {
  assert.ok(demoOrigin.endsWith(".example/"));
  assert.match(demoFixtures.after.html, /fictional/i);
  assert.equal(Object.hasOwn(demoFixtures.after, "recommendationRate"), false);
});
