import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { demoOperatorIdentity, handleDemoWorkspace, handleDemoReport } from "../lib/server/demo-workspace.ts";
import { handleDemoJourney } from "../lib/server/demo-journey.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId, sha256 } from "../lib/server/http.ts";
import * as disabled from "../app/api/demo/workspace/[...path]/route.ts";

test("fictional workspace adapters reject nonlocal contexts before touching data", async () => {
  const db = { prepare() { throw new Error("Must not read data"); } };
  for (const handler of [handleDemoWorkspace, handleDemoReport]) {
    for (const [environment, origin, url] of [
      ["production", "http://127.0.0.1:5174", "http://127.0.0.1:5174/api/demo/workspace/me"],
      ["isolated-synthetic", "https://citemotive.example", "https://citemotive.example/api/demo/workspace/me"],
      ["isolated-synthetic", "http://127.0.0.1:5174", "http://localhost:5174/api/demo/workspace/me"],
    ]) {
      const response = await handler(new Request(url), ["me"], { environment, origin, db, secret: "synthetic-secret-only" });
      assert.equal(response.status, 503);
      assert.equal((await response.json()).error.code, "DEMO_UNAVAILABLE");
      assert.equal(response.headers.get("x-citemotive-demo"), null);
    }
  }
  for (const method of ["GET", "POST", "PATCH", "PUT", "DELETE"]) {
    const response = disabled[method]();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
  }
});

test("demo workspace uses the saved website inquiry and retains real mutation/access controls", async () => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-demo-workspace-test-"));
  const runtime = new Miniflare({ modules: true, script: "export default {fetch(){return new Response('synthetic')}}", compatibilityDate: "2026-05-01", d1Databases: { DB: "demo-workspace-test" }, d1Persist: directory });
  try {
    const db = await runtime.getD1Database("DB"), origin = "http://127.0.0.1:5174";
    const context = { environment: "isolated-synthetic", db, origin, secret: "synthetic-workspace-secret-not-production" };
    const journal = JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"));
    for (const entry of journal.entries) {
      const sql = await readFile(new URL(`../drizzle/${entry.tag}.sql`, import.meta.url), "utf8");
      for (const statement of sql.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    const now = Date.now(), operatorId = opaqueId();
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,?,?,'Fictional local operator',1,1,?,?)")
      .bind(operatorId, demoOperatorIdentity.issuer, demoOperatorIdentity.subject, now, now).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)")
      .bind(inquiryConsent.version, inquiryConsent.text, await sha256(inquiryConsent.text), now - 1).run();
    const request = (path, method = "GET", body, headers = {}) => new Request(origin + path, {
      method, headers: { origin, "content-type": "application/json", ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const auditResponse = await handleDemoJourney(request("/api/demo/journey/audits", "POST", { variant: "after" }, { "idempotency-key": opaqueId() }), ["audits"], context);
    assert.equal(auditResponse.status, 201);
    const audit = (await auditResponse.json()).data;
    const inquiryResponse = await handleDemoJourney(request("/api/demo/journey/inquiries", "POST", { auditId: audit.id }, { "idempotency-key": opaqueId() }), ["inquiries"], context);
    assert.equal(inquiryResponse.status, 201);
    const call = (path, method, body, headers) => handleDemoWorkspace(request("/api/demo/workspace/" + path, method, body, headers), path.split("/"), context);
    const me = await call("me");
    assert.equal(me.headers.get("x-citemotive-demo"), "isolated-synthetic");
    const csrf = (await me.json()).data.csrfToken;
    const inquiries = (await (await call("inquiries")).json()).data;
    assert.equal(inquiries.length, 1);
    assert.equal(inquiries[0].websiteUrl, audit.websiteUrl);
    const payload = { inquiryId: inquiries[0].id, customerName: "Fictional browser handoff", websiteUrl: audit.websiteUrl, scopeSummary: "Fictional only; no commitment or payment" };
    const headers = { "idempotency-key": opaqueId() };
    assert.equal((await call("pilots", "POST", payload, headers)).status, 403);
    assert.equal((await call("pilots", "POST", payload, { ...headers, "x-csrf-token": csrf, origin: "https://foreign.example" })).status, 403);
    const created = await call("pilots", "POST", payload, { ...headers, "x-csrf-token": csrf });
    assert.equal(created.status, 201);
    const pilot = (await created.json()).data;
    const detail = (await (await call(`pilots/${pilot.id}`)).json()).data;
    assert.equal(detail.reportableAudit.id, audit.id);
    assert.equal(detail.reportableAudit.findings.length, 11);
    const missing = await handleDemoReport(request("/api/v1/shared-reports/" + opaqueId()), [opaqueId()], context);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("x-citemotive-demo"), "isolated-synthetic");
    await db.prepare("UPDATE cm_operators SET active=0 WHERE id=?").bind(operatorId).run();
    assert.equal((await call("me")).status, 403);
    assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_pilots").first()).n, 1);
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
  } finally {
    await runtime.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
