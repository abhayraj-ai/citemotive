import { test } from "node:test";
import assert from "node:assert/strict";
import { analyzeAgentAccess, parseSitemap, extractProducts, analyzeCatalog, auditProduct, detectPlatform } from "../lib/agent-shelf/readiness.ts";
import { beforeStore, afterStore, fixtureOrigin } from "../lib/agent-shelf/fixtures.ts";
import { scanFixture } from "../lib/agent-shelf/scan-fixture.ts";

const byId = (list, id) => list.find(item => item.id === id);
const access = (list, agent) => list.find(item => item.agent === agent);

test("AI search crawlers are judged separately from training crawlers", () => {
  const rules = { status: 200, text: "User-agent: GPTBot\nDisallow: /\n\nUser-agent: ClaudeBot\nDisallow: /\n\nUser-agent: *\nAllow: /\n" };
  const result = analyzeAgentAccess(rules, "/products/lamp");
  assert.equal(access(result, "GPTBot").allowed, false);
  assert.equal(access(result, "GPTBot").status, "info", "blocking training is a choice, not a finding");
  assert.equal(access(result, "OAI-SearchBot").status, "pass");
  assert.equal(access(result, "Claude-SearchBot").status, "pass");
});

test("a blocked search crawler is a finding; unreadable robots stays unknown", () => {
  const blocked = analyzeAgentAccess({ status: 200, text: "User-agent: PerplexityBot\nDisallow: /products/\n" }, "/products/lamp");
  assert.equal(access(blocked, "PerplexityBot").status, "review");
  assert.equal(access(blocked, "OAI-SearchBot").status, "pass");
  const missing = analyzeAgentAccess({ status: 404, text: "" }, "/products/lamp");
  assert.ok(missing.filter(a => a.role === "search").every(a => a.status === "pass"));
  for (const robots of [{ status: 500, text: "" }, { status: null, text: "" }, { status: 200, text: "<html>blocked</html>" }]) {
    const result = analyzeAgentAccess(robots, "/products/lamp");
    assert.ok(result.filter(a => a.role === "search").every(a => a.status === "unknown"));
    assert.ok(result.every(a => a.allowed === null));
  }
});

test("sitemap parsing keeps same-origin HTTPS product URLs only and refuses entities", () => {
  const xml = `<?xml version="1.0"?><urlset>
    <url><loc>${fixtureOrigin}/products/a</loc></url>
    <url><loc>https://evil.example.org/products/b</loc></url>
    <url><loc>http://lumen-and-pine.example.com/products/c</loc></url>
    <url><loc>${fixtureOrigin}/pages/about</loc></url>
    <url><loc>${fixtureOrigin}/products/d</loc></url>
    <url><loc>${fixtureOrigin}/products/e</loc></url>
    <url><loc>${fixtureOrigin}/products/f</loc></url></urlset>`;
  const summary = parseSitemap({ status: 200, text: xml }, fixtureOrigin, 3);
  assert.deepEqual(summary.productUrls, [`${fixtureOrigin}/products/a`, `${fixtureOrigin}/products/d`, `${fixtureOrigin}/products/e`]);
  const index = parseSitemap({ status: 200, text: `<sitemapindex><sitemap><loc>${fixtureOrigin}/sitemap_pages_1.xml</loc></sitemap><sitemap><loc>${fixtureOrigin}/sitemap_products_1.xml?from=1</loc></sitemap></sitemapindex>` }, fixtureOrigin);
  assert.equal(index.kind, "index");
  assert.equal(index.productSitemap, `${fixtureOrigin}/sitemap_products_1.xml?from=1`);
  assert.equal(parseSitemap({ status: 200, text: `<!DOCTYPE x [<!ENTITY a "b">]><urlset></urlset>` }, fixtureOrigin).kind, "unreadable");
  assert.equal(parseSitemap({ status: 200, text: "<urlset><url>" }, fixtureOrigin).kind, "unreadable");
  assert.equal(parseSitemap({ status: 404, text: "" }, fixtureOrigin).kind, "unreadable");
});

test("product extraction reads Product, ProductGroup and @graph markup", () => {
  const html = `<html><head>
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"WebPage"},{"@type":["Product","Thing"],"name":"Lamp","brand":"Lumen","gtin13":"123","offers":[{"@type":"Offer","price":"89.00","priceCurrency":"CAD","availability":"https://schema.org/InStock"}]}]}</script>
    <script type="application/ld+json">{"@type":"ProductGroup","name":"Mat","brand":{"@type":"Brand","name":"Lumen"},"description":"A long enough description of a felt desk mat for testing purposes.","hasVariant":[{"@type":"Product","sku":"M-1","offers":{"price":49,"priceCurrency":"CAD"}},{"@type":"Product","sku":"M-2"}]}</script>
    <script type="application/ld+json">{ not json</script>
    </head><body><p>Now $89.00</p></body></html>`;
  const page = extractProducts(html, `${fixtureOrigin}/products/lamp`);
  assert.equal(page.jsonLdBlocks, 3);
  assert.equal(page.invalidBlocks, 1);
  assert.equal(page.products.length, 2);
  const [lamp, mat] = page.products;
  assert.equal(lamp.name, "Lamp"); assert.equal(lamp.brand, "Lumen"); assert.equal(lamp.gtin, "123");
  assert.equal(lamp.price, 89); assert.equal(lamp.currency, "CAD"); assert.equal(lamp.availability, "InStock");
  assert.equal(mat.brand, "Lumen"); assert.equal(mat.sku, "M-1"); assert.equal(mat.variants, 2); assert.equal(mat.price, 49);
  assert.equal(page.priceVisible, true);
});

test("deeply nested or hostile JSON-LD does not run away", () => {
  let nested = "1";
  for (let i = 0; i < 200; i++) nested = `{"@graph":[${nested}]}`;
  const page = extractProducts(`<script type="application/ld+json">${nested}</script>`, `${fixtureOrigin}/products/x`);
  assert.equal(page.products.length, 0);
  const many = JSON.stringify(Array.from({ length: 100 }, (_, i) => ({ "@type": "Product", name: `P${i}` })));
  assert.equal(extractProducts(`<script type="application/ld+json">${many}</script>`, `${fixtureOrigin}/p/x`).products.length, 20);
});

test("Shopify catalog summary counts gaps per variant", () => {
  const summary = analyzeCatalog(beforeStore.catalog, fixtureOrigin);
  assert.equal(summary.products, 3);
  assert.equal(summary.variants, 3);
  assert.equal(summary.variantsMissingBarcode, 2);
  assert.equal(summary.missingDescription, 2);
  assert.equal(summary.missingType, 1);
  assert.equal(analyzeCatalog({ status: 404, text: "" }, fixtureOrigin), null);
  assert.equal(analyzeCatalog({ status: 200, text: "<html>" }, fixtureOrigin), null);
  assert.equal(analyzeCatalog({ status: 200, text: '{"products":"nope"}' }, fixtureOrigin), null);
});

test("catalog-sourced products are not penalized for fields Shopify cannot expose", () => {
  const [sample] = analyzeCatalog(afterStore.catalog, fixtureOrigin).sample;
  const checks = auditProduct(sample);
  assert.equal(byId(checks, "shipping").present, true);
  assert.equal(byId(checks, "returns").present, true);
  assert.equal(byId(checks, "price").present, true);
});

test("before/after fictional store: findings, fix queue and honest limits", () => {
  assert.equal(detectPlatform(beforeStore.homepage), "shopify");
  const before = scanFixture(beforeStore);
  assert.equal(byId(before.findings, "search-crawlers").status, "review");
  assert.match(byId(before.findings, "search-crawlers").evidence, /OAI-SearchBot, PerplexityBot/);
  assert.equal(byId(before.findings, "product-schema").status, "review");
  assert.match(byId(before.findings, "product-schema").evidence, /1 of 3 .*1 rendered only with JavaScript/);
  assert.equal(byId(before.findings, "price-consistency").status, "review");
  assert.equal(byId(before.findings, "catalog-identifiers").status, "review");
  assert.equal(before.fixes[0].priority, 1);
  assert.ok(before.fixes.some(f => f.id === "unblock"));
  assert.ok(before.fixes.some(f => f.id === "attr-identifier"));
  assert.equal(before.products.length, 3, "pages without product data still count");
  assert.equal(before.products.filter(p => !p.readable).length, 2);
  assert.equal(before.products.filter(p => p.requiredMissing === 0).length, 0);
  assert.match(before.fixes.find(f => f.id === "attr-identifier").affects, /^1 of 1 products with data/);
  assert.ok(before.limitations.some(l => /does not measure how often AI assistants recommend/.test(l)));

  const after = scanFixture(afterStore);
  for (const finding of after.findings) assert.equal(finding.status, "pass", finding.id);
  assert.equal(after.fixes.length, 0);
  assert.equal(access(after.agentAccess, "GPTBot").allowed, false, "training opt-out is kept");
  assert.ok(after.products.every(p => p.requiredMissing === 0));
});

import { collectStore } from "../services/audit-executor/collect-store.mjs";
import { createScanTransport } from "../services/audit-executor/bounded-transport.mjs";

function fakeTransport(store, overrides = {}) {
  const requested = [];
  const routes = new Map([
    ["/", { type: "text/html; charset=utf-8", body: store.homepage }],
    ["/robots.txt", { type: "text/plain", ...store.robots, body: store.robots.text }],
    ["/sitemap.xml", { type: "application/xml", ...store.sitemap, body: store.sitemap.text }],
    ["/products.json?limit=250", { type: "application/json", ...store.catalog, body: store.catalog.text }],
    ...store.pages.map(p => [new URL(p.url).pathname, { type: "text/html", body: p.html }]),
  ]);
  let config;
  const factory = c => {
    config = c;
    return {
      usage: { resources: requested.length },
      dispose() {},
      async fetch(url) {
        const u = new URL(url); const key = u.pathname + u.search;
        requested.push(key);
        if (requested.length > 8) throw new Error("over budget");
        const route = overrides[key] ?? routes.get(key);
        if (route === "fail") throw Object.assign(new Error("x"), { code: "AUDIT_FETCH_UNAVAILABLE" });
        if (!route) return { status: 404, text: "", headers: { contentType: "text/html" }, url, redirects: [] };
        return { status: route.status ?? 200, text: route.body, headers: { contentType: route.type }, url, redirects: [] };
      },
    };
  };
  return { factory, requested, config: () => config };
}

test("store collector: bounded fetch plan through isolated analysis", { timeout: 30000 }, async () => {
  const fake = fakeTransport(beforeStore);
  const result = await collectStore(`${fixtureOrigin}/`, { createTransport: fake.factory });
  assert.equal(fake.config().profile, "store");
  assert.deepEqual(fake.requested, ["/", "/robots.txt", "/sitemap.xml", "/products.json?limit=250",
    "/products/linen-desk-lamp", "/products/oak-monitor-riser", "/products/wool-felt-desk-mat"]);
  assert.equal(result.checkVersion, "agent-shelf-readiness-v1");
  const live = result.report, fixture = scanFixture(beforeStore);
  assert.deepEqual(live.findings.map(f => [f.id, f.status]), fixture.findings.map(f => [f.id, f.status]));
  assert.deepEqual(live.fixes.map(f => f.id), fixture.fixes.map(f => f.id));
  assert.ok(result.sources.every(s => s.outcome === "fetched"));

  const after = await collectStore(`${fixtureOrigin}/`, { createTransport: fakeTransport(afterStore).factory });
  assert.ok(after.report.findings.every(f => f.status === "pass"));
});

test("store collector degrades to unknown instead of guessing", { timeout: 30000 }, async () => {
  const fake = fakeTransport(beforeStore, { "/robots.txt": "fail", "/products/oak-monitor-riser": "fail" });
  const result = await collectStore(`${fixtureOrigin}/`, { createTransport: fake.factory });
  assert.equal(result.report.findings.find(f => f.id === "search-crawlers").status, "unknown");
  assert.match(result.report.findings.find(f => f.id === "product-schema").evidence, /of 2 sampled/);
  assert.ok(result.report.limitations.some(l => /robots could not be retrieved/.test(l)));
  await assert.rejects(collectStore(`${fixtureOrigin}/`, { createTransport: fakeTransport(beforeStore, { "/": "fail" }).factory }), { code: "SCAN_UNAVAILABLE" });
  for (const bad of ["http://shop.example.com/", "https://shop.example.com/products/x", "https://127.0.0.1/", "https://shop.local/"])
    await assert.rejects(collectStore(bad, { createTransport: fake.factory }), { name: "DestinationPolicyError" });
  await assert.rejects(collectStore(`${fixtureOrigin}/`, { allowPrivate: true }), { code: "SCAN_UNAVAILABLE" });
  await assert.rejects(collectStore(`${fixtureOrigin}/`, { scanMs: 60000 }), { code: "SCAN_UNAVAILABLE" });
});

test("transport profiles are fixed names, not caller-supplied limits", () => {
  for (const config of [{ profile: "huge" }, { profile: { toString: () => "store" } }, { profile: "website", scanMs: 30000 }, { profile: "store", scanMs: 40001 }, { resources: 99 }])
    assert.throws(() => createScanTransport(config), { code: "AUDIT_TRANSPORT_STATE" });
  createScanTransport({ profile: "store", scanMs: 40000 }).dispose();
  createScanTransport().dispose();
});
