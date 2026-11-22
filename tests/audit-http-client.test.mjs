import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { Miniflare } from "miniflare";
import { createAuditExecutionClient } from "../lib/server/audit-execution-client.ts";
import { executionPath, executionInputSchema, executionResultSchema, homeCodes, auxiliaryCodes } from "../lib/audit-execution-contract.ts";
import { openLocalAdmissionStore } from "../services/audit-executor/local-admission-store.mjs";
import { startLocalExecutionServer } from "../services/audit-executor/local-http-server.mjs";

const origin = "https://after.example.com/";
function fixture(url = origin) {
  const date = new Date().toISOString();
  return { websiteUrl: url, finalUrl: url, checkVersion: "bounded-technical-v1", checkedAt: date, status: "complete",
    findings: [...homeCodes, ...auxiliaryCodes].map(id => ({ id, status: "pass", source: homeCodes.includes(id) ? "homepage" : id === "sitemap" ? "sitemap" : "robots" })),
    sources: ["homepage", "robots", "sitemap"].map(role => { const sourceUrl = role === "homepage" ? url : new URL(role === "robots" ? "/robots.txt" : "/sitemap.xml", url).href;
      return { role, requestedUrl: sourceUrl, url: sourceUrl, httpStatus: 200, observedAt: date, outcome: "fetched", redirects: [] }; }),
    limitations: ["Synthetic HTTP protocol fixture."], usage: { resources: 3, requests: 3, decodedBytes: 100 } };
}
const state = value => error => { assert.equal(error.dispatchState, value); assert.equal(error.message, "The audit execution result is unavailable."); return true; };
const bind = server => new Promise((resolve, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${server.address().port}${executionPath}`)); });
const close = server => new Promise(resolve => { server.closeAllConnections(); server.close(resolve); });
function raw(endpoint, payload) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(Number(new URL(endpoint).port), "127.0.0.1"), chunks = [];
    socket.setTimeout(4000, () => { socket.destroy(); reject(new Error("Local HTTP fixture timed out")); });
    socket.on("connect", () => socket.write(payload)); socket.on("data", chunk => chunks.push(chunk));
    socket.on("error", reject); socket.on("end", () => resolve(Buffer.concat(chunks).toString()));
  });
}

test("portable execution client across a real localhost HTTP adapter", { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-http-")), key = randomBytes(32), keyId = "local-http";
  const store = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory, "admission.sqlite") });
  let calls = 0, mode = "normal", entered, cancelled = false;
  const context = { environment: "isolated-local", keyRing: new Map([[keyId, key]]), store, execute: async (url, { signal }) => {
    calls++; entered?.();
    if (mode === "hang") await new Promise((_, reject) => {
      const abort = () => { cancelled = true; reject(Object.assign(new Error(), { code: "AUDIT_CANCELLED" })); };
      signal.addEventListener("abort", abort, { once: true }); if (signal.aborted) abort();
    });
    return fixture(url);
  } };
  const server = await startLocalExecutionServer({ context });
  const client = createAuditExecutionClient({ environment: "isolated-local", endpoint: server.endpoint, keyId, key });
  try {
    await t.test("Web Crypto signing interoperates with Node verification and replay never rescans", async () => {
      const attempt = client.prepare(origin), before = calls;
      assert.equal(Object.isFrozen(attempt.input), true);
      assert.equal((await client.execute(attempt)).findings.length, 11);
      await assert.rejects(client.execute(attempt), error => { assert.equal(error.code, "EXECUTION_REPLAYED"); return state("uncertain")(error); });
      assert.equal(calls, before + 1);
    });
    await t.test("invalid local inputs and pre-dispatch cancellation send no work", async () => {
      const before = calls;
      for (const website of ["garbage", "http://example.com/", "https://127.0.0.1/", origin + "path"]) assert.throws(() => client.prepare(website), state("not_dispatched"));
      const abort = new AbortController(); abort.abort();
      await assert.rejects(client.execute(client.prepare(origin), abort.signal), state("not_dispatched"));
      const expired = client.prepare(origin); await assert.rejects(client.execute({ ...expired, input: { ...expired.input, expiresAt: 1 } }), state("not_dispatched"));
      for (const endpoint of ["http://192.168.1.1" + executionPath, "http://localhost:4000" + executionPath, server.endpoint + "?debug=1", "https://user:secret@example.com" + executionPath])
        assert.throws(() => createAuditExecutionClient({ environment: "isolated-local", endpoint, keyId, key }), state("not_dispatched"));
      assert.throws(() => createAuditExecutionClient({ environment: "production", endpoint: server.endpoint, keyId, key }), state("not_dispatched"));
      assert.equal(calls, before);
    });
    await t.test("unauthorized responses mean known-not-started and do not trigger automatic retries", async () => {
      const before = calls, wrong = createAuditExecutionClient({ environment: "isolated-local", endpoint: server.endpoint, keyId, key: randomBytes(32) });
      await assert.rejects(wrong.execute(wrong.prepare(origin)), state("not_started")); assert.equal(calls, before);
    });
    await t.test("caller disconnect and absolute client timeout abort admitted service work", async () => {
      mode = "hang";
      const ready = new Promise(resolve => { entered = resolve; }), abort = new AbortController();
      const pending = client.execute(client.prepare(origin), abort.signal); await ready; abort.abort();
      await assert.rejects(pending, state("uncertain"));
      for (let i = 0; i < 50 && !cancelled; i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(cancelled, true); cancelled = false;
      await assert.rejects(client.execute(client.prepare(origin, 200)), state("uncertain"));
      for (let i = 0; i < 50 && !cancelled; i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(cancelled, true); mode = "normal"; entered = undefined;
      assert.equal((await client.execute(client.prepare(origin))).status, "complete");
    });
    await t.test("ingress rejects wrong or duplicate authority, oversized headers and slow headers", async () => {
      const authority = new URL(server.endpoint).host, before = calls;
      for (const payload of [`POST ${executionPath} HTTP/1.1\r\nHost: evil.example.com\r\nContent-Length: 0\r\n\r\n`,
        `POST ${executionPath} HTTP/1.1\r\nHost: ${authority}\r\nHost: ${authority}\r\nContent-Length: 0\r\n\r\n`,
        `POST ${executionPath} HTTP/1.1\r\nHost: ${authority}\r\nX-Large: ${"x".repeat(9000)}\r\n\r\n`]) assert.match(await raw(server.endpoint, payload), /^HTTP\/1\.1 400/);
      const start = performance.now();
      assert.match(await raw(server.endpoint, `POST ${executionPath} HTTP/1.1\r\nHost: ${authority}\r\nX-Slow: `), /^HTTP\/1\.1 (400|408)/);
      assert.ok(performance.now() - start < 3500); assert.equal(calls, before);
    });
    await t.test("shared wire validation has no Node imports and handles malformed URLs", async () => {
      for (const filename of ["../lib/audit-execution-contract.ts", "../lib/server/audit-execution-client.ts"]) assert.doesNotMatch(await readFile(new URL(filename, import.meta.url), "utf8"), /from ["']node:|\bBuffer\b|process\.env/);
      assert.equal(executionInputSchema.safeParse({ version: "audit-execution-v1", requestId: "a".repeat(32), websiteUrl: "not a URL", expiresAt: Date.now() + 1000 }).success, false);
      assert.equal(executionResultSchema.safeParse({ ...fixture(), finalUrl: "not a URL" }).success, false);
    });
    await t.test("client signs and validates inside a Worker runtime without Node compatibility", async () => {
      const before = calls;
      const bundled = await build({ stdin: { contents: `
        import { createAuditExecutionClient } from "./lib/server/audit-execution-client.ts";
        export default { async fetch(request, env) {
          const client = createAuditExecutionClient({environment:"isolated-local",endpoint:env.ENDPOINT,keyId:env.KEY_ID,key:new Uint8Array(env.TEST_KEY)});
          const attempt = client.prepare("https://after.example.com/");
          const result = await client.execute(attempt);
          let replay;
          try { await client.execute(attempt); } catch (error) { replay = {code:error.code,dispatchState:error.dispatchState}; }
          return Response.json({result,replay});
        }};`, resolveDir: fileURLToPath(new URL("../", import.meta.url)), loader: "ts" }, bundle: true, platform: "browser", format: "esm", write: false });
      const runtime = new Miniflare({ modules: true, script: bundled.outputFiles[0].text, compatibilityDate: "2026-05-01",
        bindings: { ENDPOINT: server.endpoint, KEY_ID: keyId, TEST_KEY: [...key] } });
      try {
        const response = await runtime.dispatchFetch("https://worker.example.com/");
        assert.equal(response.status, 200);
        const body = await response.json();
        assert.equal(body.result.websiteUrl, origin); assert.equal(body.result.findings.length, 11);
        assert.deepEqual(body.replay, { code: "EXECUTION_REPLAYED", dispatchState: "uncertain" });
        assert.equal(calls, before + 1);
      } finally { await runtime.dispose(); }
    });
  } finally { await server.close(); store.close(); await rm(directory, { recursive: true, force: true }); }
});

test("client refuses redirected, malformed and mismatched replies without retry", { timeout: 15000 }, async t => {
  let mode = "normal", requests = 0, trapCalls = 0;
  const trap = http.createServer((_request, response) => { trapCalls++; response.end("must not receive signatures"); });
  const trapEndpoint = await bind(trap);
  const server = http.createServer(async (request, response) => {
    requests++; const chunks = []; for await (const chunk of request) chunks.push(chunk);
    const input = JSON.parse(Buffer.concat(chunks).toString());
    response.setHeader("content-type", "application/json");
    const payload = { version: "audit-execution-v1", requestId: input.requestId, data: fixture(input.websiteUrl) };
    if (mode === "redirect") { response.writeHead(307, { location: trapEndpoint }); response.end(); return; }
    if (mode === "large") { response.write("x".repeat(65536)); response.end("x"); return; }
    if (mode === "truncated") { response.setHeader("content-length", "2000"); response.write("{"); response.destroy(); return; }
    if (mode === "hang") return;
    if (mode === "html") { response.setHeader("content-type", "text/html"); response.end("private stack"); return; }
    if (mode === "correlation") payload.requestId = "0".repeat(32);
    if (mode === "private") payload.data.sources[0].url = "https://127.0.0.1/";
    if (mode === "extra") payload.data.rawHtml = "secret";
    if (mode === "service-failure") { response.writeHead(503); response.end(JSON.stringify({ error: { code: "EXECUTION_UNAVAILABLE", message: "safe" } })); return; }
    response.end(JSON.stringify(payload));
  });
  const endpoint = await bind(server), client = createAuditExecutionClient({ environment: "isolated-local", endpoint, keyId: "local", key: randomBytes(32) });
  try {
    for (const value of ["redirect", "large", "truncated", "html", "correlation", "private", "extra", "service-failure", "hang"]) await t.test(value, async () => {
      mode = value; const before = requests;
      await assert.rejects(client.execute(client.prepare(origin, value === "hang" ? 100 : 20000)), state("uncertain"));
      assert.equal(requests, before + 1); assert.equal(trapCalls, 0);
    });
  } finally { await close(server); await close(trap); }
});
