import { test } from "node:test";
import assert from "node:assert/strict";
import { wilson, clearlyDifferent, confidenceOf, formatInterval } from "../lib/measurement/stats.ts";
import { observe } from "../lib/measurement/detect.ts";
import { runPanel, estimate, PanelConfigError } from "../lib/measurement/runner.ts";
import { createEngines, parseOpenAI, parsePerplexity, parseGemini } from "../services/measurement/engines.mjs";

const close = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test("Wilson intervals match published values and stay inside [0, 1]", () => {
  const half = wilson(5, 10); close(half.low, 0.236593); close(half.high, 0.763407);
  const none = wilson(0, 10); assert.equal(none.low, 0); close(none.high, 0.277531);
  const all = wilson(20, 20); close(all.low, 0.838876); assert.equal(all.high, 1);
  assert.deepEqual(wilson(0, 0), { rate: 0, low: 0, high: 1, n: 0, successes: 0 });
  for (const bad of [[3, 2], [-1, 5], [1.5, 4]]) assert.throws(() => wilson(...bad), RangeError);
  assert.equal(confidenceOf(49), "anecdotal"); assert.equal(confidenceOf(50), "directional");
  assert.equal(clearlyDifferent(wilson(5, 10), wilson(6, 10)), false);
  assert.equal(clearlyDifferent(wilson(45, 50), wilson(5, 50)), true);
  assert.match(formatInterval(wilson(5, 10)), /^50% \(95% range 24–76%, n=10\)$/);
});

const brands = [
  { id: "apple", names: ["Apple"], domains: ["apple.com"] },
  { id: "lp", names: ["Lumen & Pine", "Lumen and Pine"], domains: ["lumen-and-pine.example.com"] },
  { id: "dw", names: ["Deskwell"], domains: ["deskwell.example.com"] },
];

test("brand detection: whole words, aliases, order and cited domains", () => {
  const obs = observe({ text: "Try Deskwell first. A pineapple-yellow lamp from lumen and pine is also good.", citations: ["https://shop.lumen-and-pine.example.com/p/1", "not a url", "https://evil-apple.com/"] }, brands);
  const get = id => obs.find(o => o.brandId === id);
  assert.equal(get("apple").mentioned, false, "pineapple is not Apple");
  assert.equal(get("apple").linked, false, "evil-apple.com is not apple.com");
  assert.equal(get("lp").mentioned, true); assert.equal(get("lp").linked, true); assert.equal(get("lp").position, 2);
  assert.equal(get("dw").position, 1); assert.equal(get("dw").linked, false);
  assert.equal(observe({ text: "Apple's lamp (Apple) — APPLE.", citations: ["https://www.apple.com/x"] }, brands)[0].linked, true);
});

function fakeEngine(id, answers, usdPerCall = 0.01) {
  let i = 0;
  return { id, label: id, model: "test-model", method: "api", usdPerCall, calls: () => i,
    async ask() { const a = answers[i++ % answers.length]; if (a instanceof Error) throw a; return a; } };
}
const prompts = [{ id: "p1", text: "best desk lamp" }, { id: "p2", text: "best riser" }];

test("panel runner: rates per engine and overall, failures kept separate", async () => {
  const yes = { text: "Lumen & Pine is great", citations: ["https://lumen-and-pine.example.com/"] };
  const no = { text: "Try Deskwell", citations: [] };
  const a = fakeEngine("a", [yes, yes, no, Object.assign(new Error("Upstream said key sk-123 is bad"), { code: "ENGINE_HTTP_500" })]);
  const b = fakeEngine("b", [no]);
  const result = await runPanel({ prompts, brands, targetBrandId: "lp", runsPerPrompt: 4, engines: [a, b], budget: { maxCalls: 16, maxUsd: 1 } });
  assert.equal(result.samples.length, 16);
  const ea = result.engines.find(e => e.engineId === "a");
  assert.equal(ea.answered, 6); assert.equal(ea.failed, 2);
  assert.equal(ea.brands.find(x => x.brandId === "lp").mention.successes, 4);
  assert.equal(ea.brands.find(x => x.brandId === "lp").link.successes, 4);
  assert.equal(result.overall.answered, 14);
  assert.ok(result.samples.filter(s => !s.ok).every(s => s.error === "ENGINE_HTTP_500" && !JSON.stringify(s).includes("sk-123")));
  assert.equal(result.spentUsd, 0.16);
  assert.deepEqual(result.samples.slice(0, 3).map(s => [s.engineId, s.promptId, s.run]), [["a", "p1", 1], ["a", "p1", 2], ["a", "p1", 3]]);
  assert.ok(result.samples.every(s => s.method === "api" && s.model === "test-model"));
});

test("panel runner refuses to start over budget and stops when cancelled", async () => {
  const engine = fakeEngine("a", [{ text: "x", citations: [] }], 0.5);
  const base = { prompts, brands, targetBrandId: "lp", runsPerPrompt: 3, engines: [engine] };
  assert.deepEqual(estimate(base), { calls: 6, usd: 3 });
  await assert.rejects(runPanel({ ...base, budget: { maxCalls: 5, maxUsd: 100 } }), PanelConfigError);
  await assert.rejects(runPanel({ ...base, budget: { maxCalls: 100, maxUsd: 2.99 } }), PanelConfigError);
  assert.equal(engine.calls(), 0, "no call is made when the plan exceeds the budget");
  await assert.rejects(runPanel({ ...base, targetBrandId: "nope", budget: { maxCalls: 6, maxUsd: 3 } }), PanelConfigError);
  const controller = new AbortController(); controller.abort();
  const cancelled = await runPanel({ ...base, budget: { maxCalls: 6, maxUsd: 3 } }, { signal: controller.signal });
  assert.equal(cancelled.stoppedEarly, "cancelled"); assert.equal(cancelled.samples.length, 0);
});

test("provider responses parse into text and source URLs", () => {
  const openai = parseOpenAI({ output: [{ type: "web_search_call" }, { type: "message", content: [{ type: "output_text", text: "Lumen & Pine lamp", annotations: [{ type: "url_citation", url: "https://lumen-and-pine.example.com/p" }, { type: "url_citation", url: "javascript:alert(1)" }] }] }] });
  assert.deepEqual(openai, { text: "Lumen & Pine lamp", citations: ["https://lumen-and-pine.example.com/p"] });
  assert.deepEqual(parsePerplexity({ choices: [{ message: { content: "Deskwell" } }], search_results: [{ url: "https://deskwell.example.com/" }], citations: ["https://ignored.example.com/"] }).citations, ["https://deskwell.example.com/"]);
  assert.deepEqual(parsePerplexity({ choices: [{ message: { content: "Deskwell" } }], citations: ["https://deskwell.example.com/"] }).citations, ["https://deskwell.example.com/"]);
  const gemini = parseGemini({ candidates: [{ content: { parts: [{ text: "Use " }, { text: "Deskwell" }] }, groundingMetadata: { groundingChunks: [{ web: { uri: "https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc", title: "deskwell.example.com" } }] } }] });
  assert.deepEqual(gemini, { text: "Use Deskwell", citations: ["https://deskwell.example.com/"] });
  for (const parse of [parseOpenAI, parsePerplexity, parseGemini]) assert.throws(() => parse({}), { code: "ENGINE_EMPTY_ANSWER" });
});

test("engines: keys only in headers, missing keys skipped, errors sanitized", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, init });
    if (url.includes("perplexity")) return new Response("upstream says: your key pplx-SECRET is invalid", { status: 401 });
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Deskwell" }] } }] }), { status: 200 });
  };
  const env = { GEMINI_API_KEY: "g-SECRET", PERPLEXITY_API_KEY: "pplx-SECRET" };
  const { engines, skipped } = createEngines([
    { id: "gemini", model: "gemini-test", usdPerCall: 0.01 },
    { id: "perplexity", model: "sonar", usdPerCall: 0.01 },
    { id: "openai", model: "gpt-test", usdPerCall: 0.01 },
  ], { env, fetchImpl });
  assert.deepEqual(skipped, [{ id: "openai", reason: "OPENAI_API_KEY is not set" }]);
  const answer = await engines[0].ask("best desk lamp", AbortSignal.timeout(1000));
  assert.equal(answer.text, "Deskwell");
  assert.ok(!seen[0].url.includes("SECRET"), "Gemini key is not in the URL");
  assert.equal(seen[0].init.headers["x-goog-api-key"], "g-SECRET");
  assert.equal(seen[0].init.redirect, "error");
  await assert.rejects(engines[1].ask("x", AbortSignal.timeout(1000)), error => error.code === "ENGINE_AUTH" && !error.message.includes("SECRET"));
  for (const bad of [{ id: "__proto__", model: "m", usdPerCall: 0 }, { id: "openai", usdPerCall: 0 }, { id: "openai", model: "m" }, { id: "openai", model: "bad model/../x", usdPerCall: 0 }])
    assert.throws(() => createEngines([bad], { env, fetchImpl }));
});
