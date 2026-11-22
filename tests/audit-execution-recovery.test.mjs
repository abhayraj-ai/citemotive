import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { recoverAuditExecution } from "../lib/server/audit-execution-recovery.ts";
import { createAuditExecutionClient, ExecutionClientError } from "../lib/server/audit-execution-client.ts";
import { reserveOperation } from "../lib/server/inquiries.ts";
import { opaqueId } from "../lib/server/http.ts";
import { homeCodes, auxiliaryCodes } from "../lib/audit-execution-contract.ts";
import { startLocalExecutionServer } from "../services/audit-executor/local-http-server.mjs";
import { openLocalAdmissionStore } from "../services/audit-executor/local-admission-store.mjs";

const origin = "https://after.example.com/", scope = "POST:/api/v1/audits";
function fixture() {
  const date = new Date().toISOString();
  return { websiteUrl: origin, finalUrl: origin, checkVersion: "bounded-technical-v1", checkedAt: date, status: "complete",
    findings: [...homeCodes, ...auxiliaryCodes].map(id => ({ id, status: "pass", source: homeCodes.includes(id) ? "homepage" : id === "sitemap" ? "sitemap" : "robots" })),
    sources: ["homepage", "robots", "sitemap"].map(role => { const url = role === "homepage" ? origin : new URL(role === "robots" ? "/robots.txt" : "/sitemap.xml", origin).href;
      return { role, requestedUrl: url, url, httpStatus: 200, observedAt: date, outcome: "fetched", redirects: [] }; }),
    limitations: ["Synthetic execution-recovery fixture; not a customer result."], usage: { resources: 3, requests: 3, decodedBytes: 100 } };
}
const code = expected => error => { assert.equal(error.code, expected); assert.doesNotMatch(error.message, /PRIVATE_DIAGNOSTIC/); return true; };

test("durable application execution checkpoints on disposable D1 and local HTTP", { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-execution-recovery-"));
  const options = { modules: true, script: "export default {fetch(){return new Response('synthetic')}}", compatibilityDate: "2026-05-01", d1Databases: { DB: "audit-recovery-test" }, d1Persist: join(directory, "d1") };
  let runtime = new Miniflare(options), db = await runtime.getD1Database("DB"), executions = 0;
  const key = randomBytes(32), keyId = "local-recovery";
  const store = openLocalAdmissionStore({ environment: "isolated-local", path: join(directory, "admission.sqlite") });
  const server = await startLocalExecutionServer({ context: { environment: "isolated-local", keyRing: new Map([[keyId, key]]), store,
    execute: async () => { executions++; return fixture(); } } });
  const client = createAuditExecutionClient({ environment: "isolated-local", endpoint: server.endpoint, keyId, key });
  const context = extra => ({ environment: "isolated-local", db, client, ...extra });
  const checkpoint = async lease => {
    const row = await db.prepare("SELECT * FROM cm_idempotency_records WHERE id=?").bind(lease.id).first();
    return { row, value: row.response_json === null ? null : JSON.parse(row.response_json) };
  };
  async function reserve() {
    const keyHash = opaqueId(), fingerprint = opaqueId(), reservation = await reserveOperation(db, keyHash, fingerprint, Date.now(), scope);
    assert.ok(reservation.lease); return { lease: reservation.lease, keyHash, fingerprint };
  }
  async function takeOver(item) {
    await db.prepare("UPDATE cm_idempotency_records SET lease_until=0 WHERE id=?").bind(item.lease.id).run();
    return (await reserveOperation(db, item.keyHash, item.fingerprint, Date.now(), scope)).lease;
  }
  function faultDb(phase, after) {
    let fired = false;
    const wrap = (statement, sql, args = []) => ({
      bind: (...values) => wrap(statement.bind(...values), sql, values),
      first: async (...values) => {
        if (!fired && sql.startsWith("UPDATE cm_idempotency_records SET response_json=") && typeof args[0] === "string" && JSON.parse(args[0]).phase === phase) {
          fired = true; if (after) await statement.first(...values); throw new Error("PRIVATE_DIAGNOSTIC simulated checkpoint outage");
        }
        return statement.first(...values);
      },
    });
    return { prepare: sql => wrap(db.prepare(sql), sql), batch: (...args) => db.batch(...args) };
  }
  try {
    const journal = JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"));
    for (const entry of journal.entries) {
      const sql = await readFile(new URL(`../drizzle/${entry.tag}.sql`, import.meta.url), "utf8");
      for (const statement of sql.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    await t.test("identity and dispatch marker persist before HTTP; a saved result needs no second call", async () => {
      const { lease } = await reserve(), before = executions; let dispatches = 0;
      const observedClient = { ...client, execute: async (...args) => {
        dispatches++; const saved = await checkpoint(lease);
        assert.equal(saved.value.phase, "dispatched"); assert.deepEqual(saved.value.attempt, args[0]);
        assert.equal(saved.row.response_status, null); assert.equal(saved.row.resource_id, saved.value.auditId);
        return client.execute(...args);
      } };
      const first = await recoverAuditExecution(context({ client: observedClient }), lease, origin);
      assert.equal(first.result.findings.length, 11);
      assert.deepEqual(await recoverAuditExecution(context({ client: observedClient }), lease, origin), first);
      assert.equal(executions, before + 1); assert.equal(dispatches, 1);
      const raw = (await checkpoint(lease)).row.response_json;
      assert.doesNotMatch(raw, /PRIVATE_DIAGNOSTIC|signature|rawHtml|<!doctype|keyId/);
    });
    await t.test("lost preparation acknowledgment recovers the same identity and sends once", async () => {
      const { lease } = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("prepared", true) }), lease, origin), code("AUDIT_UNAVAILABLE"));
      const prepared = (await checkpoint(lease)).value; assert.equal(prepared.phase, "prepared"); assert.equal(executions, before);
      await recoverAuditExecution(context(), lease, origin);
      assert.deepEqual((await checkpoint(lease)).value.attempt, prepared.attempt); assert.equal(executions, before + 1);
    });
    await t.test("lost dispatch acknowledgment never permits a send or a replacement", async () => {
      const item = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("dispatched", true) }), item.lease, origin), code("AUDIT_UNAVAILABLE"));
      assert.equal((await checkpoint(item.lease)).value.phase, "dispatched");
      const lease = await takeOver(item);
      await assert.rejects(recoverAuditExecution(context(), lease, origin), code("AUDIT_EXECUTION_UNCERTAIN"));
      assert.equal(executions, before);
    });
    await t.test("lost result acknowledgment recovers the result with a new fencing generation", async () => {
      const item = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("result", true) }), item.lease, origin), code("AUDIT_UNAVAILABLE"));
      const saved = (await checkpoint(item.lease)).value; assert.equal(saved.phase, "result");
      const lease = await takeOver(item), recovered = await recoverAuditExecution(context(), lease, origin);
      assert.equal(lease.generation, item.lease.generation + 1); assert.deepEqual(recovered.result, saved.result);
      assert.equal(recovered.auditId, saved.auditId); assert.equal(executions, before + 1);
    });
    await t.test("failed result checkpoint cannot cause a repeat scan", async () => {
      const item = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("result", false) }), item.lease, origin), code("AUDIT_UNAVAILABLE"));
      assert.equal((await checkpoint(item.lease)).value.phase, "dispatched");
      await assert.rejects(recoverAuditExecution(context(), await takeOver(item), origin), code("AUDIT_EXECUTION_UNCERTAIN"));
      assert.equal(executions, before + 1);
    });
    await t.test("concurrent callers and stale owners cannot dispatch or overwrite twice", async () => {
      const item = await reserve(); let calls = 0, enter, release;
      const entered = new Promise(resolve => { enter = resolve; }), gate = new Promise(resolve => { release = resolve; });
      const pending = recoverAuditExecution(context({ client: { ...client, execute: async () => { calls++; enter(); await gate; return fixture(); } } }), item.lease, origin);
      await entered;
      await assert.rejects(recoverAuditExecution(context(), item.lease, origin), code("AUDIT_EXECUTION_UNCERTAIN"));
      const newer = await takeOver(item); release();
      await assert.rejects(pending, code("AUDIT_UNAVAILABLE"));
      await assert.rejects(recoverAuditExecution(context(), item.lease, origin), code("AUDIT_UNAVAILABLE"));
      await assert.rejects(recoverAuditExecution(context(), newer, origin), code("AUDIT_EXECUTION_UNCERTAIN")); assert.equal(calls, 1);
    });
    await t.test("known no-start and cancellation are durable without replacement identities", async () => {
      for (const dispatchState of ["not_dispatched", "not_started", "uncertain"]) {
        const { lease } = await reserve(); let calls = 0;
        const c = context({ client: { ...client, execute: async () => { calls++; throw new ExecutionClientError("EXECUTION_UNAVAILABLE", dispatchState); } } });
        const expected = dispatchState === "uncertain" ? "AUDIT_EXECUTION_UNCERTAIN" : "AUDIT_EXECUTION_NOT_STARTED";
        await assert.rejects(recoverAuditExecution(c, lease, origin), code(expected));
        await assert.rejects(recoverAuditExecution(c, lease, origin), code(expected)); assert.equal(calls, 1);
      }
      const { lease } = await reserve(), abort = new AbortController(); abort.abort();
      await assert.rejects(recoverAuditExecution(context(), lease, origin, abort.signal), code("AUDIT_UNAVAILABLE"));
      assert.equal((await checkpoint(lease)).value, null);
    });
    await t.test("malformed, foreign, expired and contradictory state fails closed", async () => {
      const { lease } = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ environment: "production" }), lease, origin), code("AUDIT_UNAVAILABLE"));
      await recoverAuditExecution(context(), lease, origin);
      const original = (await checkpoint(lease)).value;
      for (const change of [value => { value.result.rawHtml = "PRIVATE_DIAGNOSTIC"; }, value => { value.result.websiteUrl = "https://other.example.com/"; },
        value => { value.result.sources[1].observedAt = "2020-01-01T00:00:00.000Z"; }, value => { value.phase = "unknown"; }]) {
        const value = structuredClone(original); change(value);
        await db.prepare("UPDATE cm_idempotency_records SET response_json=? WHERE id=?").bind(JSON.stringify(value), lease.id).run();
        await assert.rejects(recoverAuditExecution(context(), lease, origin), code("AUDIT_UNAVAILABLE"));
      }
      await db.prepare("UPDATE cm_idempotency_records SET response_json=? WHERE id=?").bind(JSON.stringify(original), lease.id).run();
      await assert.rejects(recoverAuditExecution(context(), lease, "https://other.example.com/"), code("AUDIT_UNAVAILABLE"));
      await assert.rejects(recoverAuditExecution(context({ now: () => Date.now() + 86400001 }), lease, origin), code("AUDIT_UNAVAILABLE"));
      assert.equal(executions, before + 1);
    });
    await t.test("checkpointed result and uncertain dispatch survive a database-runtime restart", async () => {
      const completed = await reserve(), uncertainItem = await reserve();
      const result = await recoverAuditExecution(context(), completed.lease, origin);
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("dispatched", true) }), uncertainItem.lease, origin), code("AUDIT_UNAVAILABLE"));
      const before = executions;
      await runtime.dispose(); runtime = new Miniflare(options); db = await runtime.getD1Database("DB");
      assert.deepEqual(await recoverAuditExecution(context(), await takeOver(completed), origin), result);
      await assert.rejects(recoverAuditExecution(context(), await takeOver(uncertainItem), origin), code("AUDIT_EXECUTION_UNCERTAIN"));
      assert.equal(executions, before);
    });
    await t.test("expired prepared identity is refused without replacing or sending it", async () => {
      const { lease } = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("prepared", true) }), lease, origin), code("AUDIT_UNAVAILABLE"));
      const prepared = (await checkpoint(lease)).value;
      const c = context({ now: () => prepared.attempt.input.expiresAt + 1 });
      await assert.rejects(recoverAuditExecution(c, lease, origin), code("AUDIT_EXECUTION_NOT_STARTED"));
      const saved = (await checkpoint(lease)).value;
      assert.equal(saved.phase, "refused"); assert.deepEqual(saved.attempt, prepared.attempt); assert.equal(executions, before);
    });
    await t.test("erasure blocks a prepared dispatch and fences a result racing deletion", async () => {
      async function erase(auditId) {
        const stamp = Date.now();
        await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'audit',?,'privacy_request',?,?,'authorized',?)")
          .bind(opaqueId(), auditId, stamp, opaqueId(), stamp + 86400000).run();
      }
      const { lease } = await reserve(), before = executions;
      await assert.rejects(recoverAuditExecution(context({ db: faultDb("prepared", true) }), lease, origin), code("AUDIT_UNAVAILABLE"));
      await erase((await checkpoint(lease)).value.auditId);
      await assert.rejects(recoverAuditExecution(context(), lease, origin), code("AUDIT_UNAVAILABLE")); assert.equal(executions, before);
      const running = await reserve(); let calls = 0;
      const c = context({ client: { ...client, execute: async () => {
        calls++; await erase((await checkpoint(running.lease)).value.auditId); return fixture();
      } } });
      await assert.rejects(recoverAuditExecution(c, running.lease, origin), code("AUDIT_UNAVAILABLE"));
      assert.equal((await checkpoint(running.lease)).value.phase, "dispatched");
      await assert.rejects(recoverAuditExecution(c, running.lease, origin), code("AUDIT_UNAVAILABLE")); assert.equal(calls, 1);
    });
  } finally { await server.close(); store.close(); await runtime.dispose(); await rm(directory, { recursive: true, force: true }); }
});
