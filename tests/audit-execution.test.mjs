import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { openLocalAdmissionStore } from "../services/audit-executor/local-admission-store.mjs";
import { handleExecution, executionSignature, executionPath } from "../services/audit-executor/execution-service.mjs";
import { homeCodes, auxiliaryCodes } from "../services/audit-executor/analysis-contract.mjs";

const id = () => randomBytes(16).toString("hex");
const origin = "https://after.example.com/";
function fixture(now, url = origin) {
  const date = new Date(now).toISOString();
  return { websiteUrl: url, finalUrl: url, checkVersion: "bounded-technical-v1", checkedAt: date, status: "complete",
    findings: [...homeCodes, ...auxiliaryCodes].map(id => ({ id, status: "pass", source: homeCodes.includes(id) ? "homepage" : id === "sitemap" ? "sitemap" : "robots" })),
    sources: ["homepage", "robots", "sitemap"].map(role => ({ role, requestedUrl: role === "homepage" ? url : new URL(role === "robots" ? "/robots.txt" : "/sitemap.xml", url).href,
      url: role === "homepage" ? url : new URL(role === "robots" ? "/robots.txt" : "/sitemap.xml", url).href, httpStatus: 200, observedAt: date, outcome: "fetched", redirects: [] })),
    limitations: ["Synthetic protocol fixture only."], usage: { resources: 3, requests: 3, decodedBytes: 100 } };
}

test("signed isolated audit-execution protocol and durable local admission", async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-admission-"));
  const open = new Set();
  const now = Date.now(), key = randomBytes(32), nextKey = randomBytes(32), keyRing = new Map([["local-v1", key], ["local-v2", nextKey]]);
  const store = (name = id(), limits = {}) => {
    const value = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory, name + ".sqlite"), ...limits }); open.add(value); return value;
  };
  let executions = 0;
  const context = (database = store(), overrides = {}) => ({ environment: "isolated-local", keyRing, store: database, now: () => now,
    execute: async (url, options) => { executions++; assert.ok(options.scanMs <= 20000); return fixture(now, url); }, ...overrides });
  const signed = (changes = {}) => {
    const keyId = changes.keyId ?? "local-v1", issuedAt = changes.issuedAt ?? now, nonce = changes.nonce ?? id();
    const body = changes.body ?? JSON.stringify({ version: "audit-execution-v1", requestId: changes.requestId ?? id(), websiteUrl: origin, expiresAt: changes.expiresAt ?? now + 20000 });
    const signature = executionSignature({ body, keyId, issuedAt, nonce, key: keyRing.get(keyId) ?? key });
    return new Request("https://executor.example.com" + (changes.path ?? executionPath), { method: changes.method ?? "POST",
      headers: { "content-type": "application/json", "x-citemotive-key-id": keyId, "x-citemotive-issued-at": String(issuedAt), "x-citemotive-nonce": nonce, "x-citemotive-signature": signature, ...changes.headers },
      ...((changes.method ?? "POST") === "POST" ? { body: changes.sentBody ?? body } : {}) });
  };
  const send = async (request, ctx) => {
    const response = await handleExecution(request, ctx), body = await response.json();
    assert.equal(response.headers.get("cache-control"), "no-store");
    return { response, body };
  };
  try {
    await t.test("valid signature returns correlated allowlisted data and once-only execution", async () => {
      const ctx = context(), request = signed(), retry = request.clone(), before = executions;
      const first = await send(request, ctx); assert.equal(first.response.status, 200);
      assert.equal(first.body.version, "audit-execution-v1"); assert.equal(first.body.data.findings.length, 11);
      assert.equal((await send(retry, ctx)).body.error.code, "EXECUTION_REPLAYED"); assert.equal(executions, before + 1);
    });
    await t.test("body/header/path/method changes, bad signatures and stale deadlines cannot execute", async () => {
      const ctx = context(), before = executions;
      for (const request of [signed({ sentBody: "{}" }), signed({ headers: { "x-citemotive-signature": "0".repeat(64) } }),
        signed({ keyId: "unknown" }), signed({ headers: { "x-citemotive-nonce": id() } }), signed({ headers: { "x-citemotive-issued-at": String(now - 1) } }),
        signed({ issuedAt: now + 6000 }), signed({ expiresAt: now }), signed({ expiresAt: now + 20001 })])
        assert.equal((await send(request, ctx)).response.status, 401);
      assert.equal((await send(signed({ path: executionPath + "?debug=1" }), ctx)).response.status, 404);
      assert.equal((await send(signed({ method: "GET" }), ctx)).response.status, 405);
      assert.equal((await send(signed(), { ...ctx, environment: "production" })).response.status, 503);
      assert.equal(executions, before);
    });
    await t.test("unknown input, excessive/encoded bodies and unsafe origins are rejected before admission", async () => {
      const ctx = context(), before = executions;
      for (const body of ["{bad json", "x".repeat(4097), JSON.stringify({ version: "audit-execution-v1", requestId: id(), websiteUrl: "https://127.0.0.1/", expiresAt: now + 1000 }),
        JSON.stringify({ version: "audit-execution-v1", requestId: id(), websiteUrl: origin, expiresAt: now + 1000, headers: { cookie: "secret" } })])
        assert.equal((await send(signed({ body }), ctx)).response.status, 400);
      assert.equal((await send(signed({ headers: { "content-encoding": "gzip" } }), ctx)).response.status, 400);
      assert.equal(executions, before);
    });
    await t.test("request IDs and nonces cannot be reused with different bodies, keys or nonces", async () => {
      const ctx = context(), requestId = id(), nonce = id();
      assert.equal((await send(signed({ requestId, nonce }), ctx)).response.status, 200);
      assert.equal((await send(signed({ requestId, nonce: id() }), ctx)).body.error.code, "EXECUTION_REPLAYED");
      assert.equal((await send(signed({ nonce, keyId: "local-v2" }), ctx)).body.error.code, "EXECUTION_REPLAYED");
      const body = JSON.stringify({ version: "audit-execution-v1", requestId, websiteUrl: "https://other.example.com/", expiresAt: now + 20000 });
      assert.equal((await send(signed({ body }), ctx)).body.error.code, "EXECUTION_REPLAYED");
    });
    await t.test("independent handles share concurrency ceilings and reject duplicates while work is active", async () => {
      const name = id(), firstStore = store(name), secondStore = store(name);
      let release, entered; const gate = new Promise(resolve => { release = resolve; });
      let calls = 0; const execute = async () => { calls++; entered?.(); await gate; return fixture(now); };
      const ready = new Promise(resolve => { entered = resolve; });
      const request = signed(), duplicate = request.clone();
      const first = send(request, context(firstStore, { execute })); await ready;
      const second = send(signed(), context(secondStore, { execute }));
      // Let its bounded body reader reach the admission transaction.
      await new Promise(resolve => setImmediate(resolve));
      try {
        assert.equal((await send(duplicate, context(secondStore))).body.error.code, "EXECUTION_REPLAYED");
        assert.equal((await send(signed(), context(firstStore))).body.error.code, "EXECUTION_BUSY");
      } finally { release(); }
      assert.equal((await first).response.status, 200); assert.equal((await second).response.status, 200); assert.equal(calls, 2);
      assert.equal((await send(signed(), context(secondStore))).response.status, 200);
    });
    await t.test("failed execution consumes daily allowance, finishes the active slot and cannot replay", async () => {
      const database = store(id(), { dailyLimit: 2 }), ctx = context(database), request = signed(), duplicate = request.clone();
      const failed = await send(request, { ...ctx, execute: async () => { throw new Error("secret URL and stack must not escape"); } });
      assert.equal(failed.response.status, 503); assert.ok(!JSON.stringify(failed.body).includes("secret"));
      assert.equal((await send(duplicate, ctx)).body.error.code, "EXECUTION_REPLAYED");
      assert.equal((await send(signed(), ctx)).response.status, 200);
      const denied = await send(signed(), ctx); assert.equal(denied.body.error.code, "EXECUTION_QUOTA"); assert.ok(Number(denied.response.headers.get("retry-after")) > 0);
    });
    await t.test("replay state survives close/reopen and contains no URLs, keys or original capabilities", async () => {
      const name = id(), database = store(name), nonce = id(), requestId = id(), request = signed({ nonce, requestId }), duplicate = request.clone();
      assert.equal((await send(request, context(database))).response.status, 200); database.close(); open.delete(database);
      assert.equal((await send(duplicate, context(store(name)))).body.error.code, "EXECUTION_REPLAYED");
      const inspect = new DatabaseSync(join(directory, name + ".sqlite"), { readOnly: true });
      try {
        const rows = JSON.stringify(inspect.prepare("SELECT * FROM audit_execution_attempts").all());
        for (const secret of [origin, nonce, requestId, key.toString("hex")]) assert.ok(!rows.includes(secret));
      } finally { inspect.close(); }
    });
    await t.test("clock rollback, changed stored limits and missing admission storage fail closed", async () => {
      const name = id(), database = store(name), ctx = context(database);
      await send(signed(), ctx);
      assert.equal((await send(signed(), { ...ctx, now: () => now - 1 })).response.status, 503);
      assert.throws(() => store(name, { dailyLimit: 99 }), { code: "ADMISSION_UNAVAILABLE" });
      const before = executions;
      assert.equal((await send(signed(), { ...ctx, store: { admit() { throw new Error("storage outage"); } } })).response.status, 503);
      assert.equal(executions, before);
    });
    await t.test("failed completion acknowledgement remains consumed and does not duplicate work", async () => {
      const database = store(), request = signed(), duplicate = request.clone();
      const uncertain = { admit: input => database.admit(input), finish: hash => { database.finish(hash); throw new Error("lost ack"); } };
      assert.equal((await send(request, context(uncertain))).response.status, 503);
      assert.equal((await send(duplicate, context(database))).body.error.code, "EXECUTION_REPLAYED");
    });
    await t.test("abandoned active slots survive restart and are not silently reclaimed by time", async () => {
      const name = id(), database = store(name);
      for (let i = 0; i < 2; i++) database.admit({ nonceHash: randomBytes(32).toString("hex"), requestHash: randomBytes(32).toString("hex"), now });
      database.close(); open.delete(database);
      const later = now + 86400001;
      const response = await send(signed({ issuedAt: later, expiresAt: later + 20000 }), context(store(name), { now: () => later }));
      assert.equal(response.body.error.code, "EXECUTION_BUSY");
    });
    await t.test("finished replay metadata expires only after a day and unrelated databases are refused", async () => {
      const name = id(), database = store(name);
      assert.equal((await send(signed(), context(database))).response.status, 200);
      const later = now + 86400001;
      assert.equal((await send(signed({ issuedAt: later, expiresAt: later + 20000 }), context(database, {
        now: () => later, execute: async () => fixture(later),
      }))).response.status, 200);
      const inspect = new DatabaseSync(join(directory, name + ".sqlite"), { readOnly: true });
      try { assert.equal(inspect.prepare("SELECT count(*) AS n FROM audit_execution_attempts").get().n, 1); } finally { inspect.close(); }
      const foreign = join(directory, "unrelated.sqlite"), existing = new DatabaseSync(foreign);
      existing.exec("CREATE TABLE unrelated_fixture (id INTEGER)"); existing.close();
      assert.throws(() => openLocalAdmissionStore({ environment: "isolated-local", path: foreign }), { code: "ADMISSION_UNAVAILABLE" });
      const read = new DatabaseSync(foreign, { readOnly: true });
      try { assert.deepEqual(read.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(row => row.name), ["unrelated_fixture"]); } finally { read.close(); }
    });
    await t.test("invalid, contradictory, secret-bearing or oversized collector outputs are never returned", async () => {
      const ctx = context();
      const variants = [value => ({ ...value, rawHtml: "secret" }), value => ({ ...value, websiteUrl: "https://other.example.com/" }),
        value => ({ ...value, status: "partial" }), value => ({ ...value, findings: Array(11).fill(value.findings[0]) }),
        value => ({ ...value, sources: value.sources.map(source => ({ ...source, url: "https://127.0.0.1/" })) }),
        value => ({ ...value, sources: value.sources.map(source => ({ ...source, observedAt: "2000-01-01T00:00:00.000Z" })) }),
        value => ({ ...value, sources: value.sources.map(source => ({ ...source, httpStatus: 403 })) }),
        value => {
          value.limitations = Array(25).fill("x".repeat(2000));
          for (const source of value.sources) { const long = origin + "a".repeat(1700), other = origin + "b".repeat(1700); source.redirects = [{ from: source.requestedUrl, to: long, httpStatus: 302 }, { from: long, to: other, httpStatus: 302 }, { from: other, to: source.url, httpStatus: 302 }]; }
          return value;
        }];
      for (const [index, change] of variants.entries()) assert.equal((await send(signed(), { ...ctx, execute: async () => change(fixture(now)) })).response.status, 503, `variant ${index}`);
    });
    await t.test("slow request bodies are cancelled and a key revoked during body reading cannot execute", async () => {
      const ctx = context(), before = executions, template = signed();
      let cancelled = false;
      const slow = new Request(template.url, { method: "POST", headers: template.headers, body: new ReadableStream({ cancel() { cancelled = true; } }), duplex: "half" });
      assert.equal((await send(slow, ctx)).response.status, 400); assert.equal(cancelled, true);
      const request = signed(), data = new Uint8Array(await request.arrayBuffer());
      const ownRing = new Map(keyRing);
      const revoked = new Request(request.url, { method: "POST", headers: request.headers, duplex: "half", body: new ReadableStream({ start(controller) { setTimeout(() => { ownRing.delete("local-v1"); controller.enqueue(data); controller.close(); }, 10); } }) });
      assert.equal((await send(revoked, { ...ctx, keyRing: ownRing })).response.status, 401); assert.equal(executions, before);
    });
  } finally {
    for (const database of open) database.close();
    await rm(directory, { recursive: true, force: true });
  }
});
