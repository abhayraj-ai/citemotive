import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleDemoJourney } from "../lib/server/demo-journey.ts";
import { handleOperator } from "../lib/server/operator-api.ts";
import { handleSharedReport } from "../lib/server/shared-reports.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId, sha256 } from "../lib/server/http.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";

// One connected service journey, not a browser test or real customer engagement.
// Only infrastructure/identity/consent fixtures are inserted directly. Every
// business record is created through the same handlers used by the application.
test("fictional six-week pilot: saved website inquiry through delivery and revoked report access", async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-pilot-journey-"));
  const runtime = new Miniflare({
    modules: true, script: "export default {fetch(){return new Response('synthetic')}}",
    compatibilityDate: "2026-05-01", d1Databases: { DB: "pilot-journey" }, d1Persist: directory,
  });
  try {
    const db = await runtime.getD1Database("DB");
    const journal = JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json", import.meta.url), "utf8"));
    for (const entry of journal.entries) {
      const sql = await readFile(new URL(`../drizzle/${entry.tag}.sql`, import.meta.url), "utf8");
      for (const statement of sql.split("--> statement-breakpoint").map(s => s.trim()).filter(Boolean)) await db.prepare(statement).run();
    }
    const origin = "https://citemotive.example", secret = "synthetic-six-week-journey-not-production";
    const privateSentinel = "PRIVATE_JOURNEY_EVIDENCE_NOT_FOR_CUSTOMERS";
    const demo = { environment: "isolated-synthetic", db, origin, secret };
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)")
      .bind(inquiryConsent.version, inquiryConsent.text, await sha256(inquiryConsent.text), Date.now() - 1).run();

    async function demoCall(path, input, key = opaqueId()) {
      const response = await handleDemoJourney(new Request(origin + "/api/demo/journey/" + path, {
        method: input === undefined ? "GET" : "POST",
        headers: { origin, "content-type": "application/json", "idempotency-key": key },
        ...(input === undefined ? {} : { body: JSON.stringify(input) }),
      }), path.split("/"), demo);
      assert.equal(response.status, input === undefined ? 200 : 201, `Demo ${path}`);
      return (await response.json()).data;
    }
    const audit = await demoCall("audits", { variant: "before" });
    assert.equal(audit.findings.filter(f => f.result === "pass").length, 1);
    assert.deepEqual(await demoCall(`audits/${audit.id}`), audit);
    const inquiryKey = opaqueId(), receipt = await demoCall("inquiries", { auditId: audit.id }, inquiryKey);
    assert.deepEqual(await demoCall("inquiries", { auditId: audit.id }, inquiryKey), receipt);

    const start = Date.now() + 1000, day = 86400000, iso = value => new Date(value).toISOString();
    let now = start, csrf = "";
    const operatorId = opaqueId();
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic-journey','operator','Fictional operator',1,1,?,?)")
      .bind(operatorId, start, start).run();
    const context = { db, origin, secret, identity: { issuer: "synthetic-journey", subject: "operator" }, reportSharingReady: true, now: () => now };
    async function op(method, path, body, headers = {}, expected = 200, ctx = context) {
      const response = await handleOperator(new Request(origin + "/api/v1/operator/" + path, {
        method, headers: { origin, "content-type": "application/json", "x-csrf-token": csrf, ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }), path.split("?")[0].split("/"), ctx);
      const result = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, `${method} ${path}: ${result?.error?.code ?? "unexpected status"}`);
      assertContractResponse(method, "/operator/" + path, response.status, result, response.headers, body);
      return { data: result?.data, etag: response.headers.get("etag"), body: result };
    }
    const refreshOperator = async () => { csrf = (await op("GET", "me")).data.csrfToken; };
    await op("GET", "inquiries", undefined, {}, 401, { ...context, identity: null });
    await refreshOperator();
    const inquiries = (await op("GET", "inquiries")).data;
    assert.equal(inquiries.length, 1);
    const inquiryId = inquiries[0].id;
    const inquiry = await op("GET", `inquiries/${inquiryId}`);
    assert.equal(inquiry.data.email, "fictional@example.com");
    assert.equal(inquiry.data.websiteUrl, audit.websiteUrl);
    await op("PATCH", `inquiries/${inquiryId}`, { status: "qualified", note: privateSentinel }, { "if-match": inquiry.etag });
    const pilotInput = { inquiryId, customerName: "FlowLedger — fictional six-week rehearsal", websiteUrl: audit.websiteUrl, scopeSummary: "Synthetic US$1,500 six-week scope, 25 questions and up to three improvements. No real agreement, payment or start date." };
    const pilotKey = opaqueId();
    const pilot = await op("POST", "pilots", pilotInput, { "idempotency-key": pilotKey }, 201);
    assert.deepEqual((await op("POST", "pilots", pilotInput, { "idempotency-key": pilotKey }, 201)).data, pilot.data);
    const base = `pilots/${pilot.data.id}`;
    assert.equal((await op("GET", `inquiries/${inquiryId}`)).data.status, "converted");
    const attached = (await op("GET", base)).data.reportableAudit;
    assert.equal(attached.id, audit.id);
    assert.equal(attached.findings.length, 11);
    t.diagnostic("Saved audit -> one replay-safe inquiry -> qualified inquiry -> linked draft pilot.");

    const questions = Array.from({ length: 25 }, (_, i) => ({
      questionId: opaqueId(), text: `Fictional buying scenario ${i + 1}: which invoice product fits this small team's workflow?`,
      intent: "evaluate", language: "en", market: "Canada", researchNotes: privateSentinel,
    }));
    await op("PATCH", base, { status: "active" }, { "if-match": pilot.etag }, 409);
    await op("PUT", base + "/question-set", {
      questions, agreement: { agreedBy: privateSentinel, agreedAt: iso(now - 1), agreementReference: privateSentinel },
    }, { "if-none-match": "*" });
    const ready = await op("GET", base);
    await op("PATCH", base, { status: "active", agreement: {
      scopeReference: privateSentinel, accessArrangementReference: privateSentinel,
      paymentArrangementReference: "Synthetic only: no payment", agreedStartDate: iso(start).slice(0, 10),
      confirmedBy: privateSentinel, confirmedAt: iso(now - 1),
    } }, { "if-match": ready.etag });

    const post = async (kind, body, key = opaqueId()) => (await op("POST", base + "/" + kind, body, { "idempotency-key": key }, 201)).data;
    async function sample(week) {
      const ids = [];
      for (const [i, question] of questions.entries()) {
        // Deliberately invented, including one unavailable run and one unknown
        // recommendation. These numbers exercise denominators, not performance.
        const unavailable = i === 24;
        const observation = await post("observations", {
          questionSetRevision: 1, questionId: question.questionId, promptText: question.text,
          platform: "Fictional assistant — never queried", model: "Synthetic model", collectionMethod: "manual_ui",
          searchMode: "disabled", language: "en", market: "Canada", observedAt: iso(now - 1000 + i),
          runStatus: unavailable ? "unavailable" : "success", sourceReference: privateSentinel,
          responseText: unavailable ? null : privateSentinel, citations: [],
          mentioned: unavailable ? null : i < 5 + week,
          recommended: unavailable || i === 23 ? null : i < 2 + Math.floor(week / 2),
          cited: unavailable ? null : i < 3 + week,
          failureReason: unavailable ? "Synthetic unavailable run" : null,
        });
        ids.push(observation.id);
      }
      return ids;
    }
    now += 2000;
    const baselineIds = await sample(0), changes = [], weekly = [];
    let latestIds, latestOutcomes;
    for (let week = 1; week <= 6; week++) {
      now = start + week * 7 * day;
      await refreshOperator();
      if (week === 2) {
        for (let slot = 1; slot <= 3; slot++) {
          const change = await post("improvements", {
            pageUrl: audit.websiteUrl + `page-${slot}`, rationale: `Fictional priority ${slot}`,
            proposedChange: `Fictional factual page improvement ${slot}; not published to any website.`,
          });
          const approved = await op("PATCH", base + `/improvements/${change.id}`, {
            action: "approve", revisionId: change.revisionId, customerApprover: privateSentinel,
            approvedAt: iso(now - 3000), evidenceReference: privateSentinel,
          }, { "if-match": '"v1"' });
          await op("PATCH", base + `/improvements/${change.id}`, {
            action: "publish", revisionId: change.revisionId, approvalId: approved.data.evidenceId,
            publishedAt: iso(now - 2000), evidenceReference: privateSentinel,
          }, { "if-match": '"v2"' });
          changes.push({ ...change, approvalId: approved.data.evidenceId });
        }
        await op("POST", base + "/improvements", {
          pageUrl: audit.websiteUrl + "fourth", rationale: "Rejected fourth slot", proposedChange: "Must not create",
        }, { "idempotency-key": opaqueId() }, 409);
      }
      if (week === 3) {
        const change = changes[0], path = base + `/improvements/${change.id}`;
        const revised = await op("PATCH", path, {
          action: "revise", pageUrl: audit.websiteUrl + "page-1", rationale: "Fictional revision",
          proposedChange: "Revised fictional wording requiring new approval.",
        }, { "if-match": '"v3"' });
        const publish = { action: "publish", revisionId: revised.data.revisionId, approvalId: change.approvalId, publishedAt: iso(now - 2000), evidenceReference: privateSentinel };
        await op("PATCH", path, publish, { "if-match": '"v4"' }, 409);
        const approved = await op("PATCH", path, {
          action: "approve", revisionId: revised.data.revisionId, customerApprover: privateSentinel,
          approvedAt: iso(now - 3000), evidenceReference: privateSentinel,
        }, { "if-match": '"v4"' });
        await op("PATCH", path, { ...publish, approvalId: approved.data.evidenceId }, { "if-match": '"v5"' });
        changes[0] = { ...change, revisionId: revised.data.revisionId, approvalId: approved.data.evidenceId };
      }
      latestIds = await sample(week);
      latestOutcomes = [];
      for (const metric of ["ai_referral_visits", "qualified_leads"]) {
        const outcome = await post("outcomes", {
          periodStart: iso(start + (week - 1) * 7 * day), periodEnd: iso(now), metric, value: null,
          sourceReference: privateSentinel, method: "No real collection performed",
          definition: "Would require agreed customer analytics/CRM definitions", limitations: "Fictional data only",
          missingReason: "No real customer analytics or CRM access",
        });
        latestOutcomes.push({ id: outcome.id, sourceLabel: "Fictional outcome — unavailable" });
      }
      const input = {
        kind: "weekly", periodStart: iso(start), periodEnd: iso(now),
        summary: `Fictional week ${week} cumulative review; not measured growth.`,
        limitations: "All assessments, approvals and publication records are synthetic; no AI queried or website changed.",
        baselineObservationIds: baselineIds, followupObservationIds: latestIds,
        improvementRevisionIds: changes.map(change => change.revisionId), outcomes: latestOutcomes,
        auditFindings: [{ auditId: audit.id, findingIds: attached.findings.map(f => f.id) }],
      };
      const reportKey = opaqueId(), created = await post("reports", input, reportKey);
      assert.deepEqual(await post("reports", input, reportKey), created);
      const saved = (await op("GET", base + `/reports/${created.id}`)).data;
      const b = saved.snapshot.visibility.baseline[0], f = saved.snapshot.visibility.followup[0];
      assert.equal(b.uniqueQuestions, 25);
      assert.equal(f.uniqueQuestions, 25);
      assert.equal(f.attempted, 25);
      assert.equal(f.unavailable, 1);
      assert.equal(f.mentioned.denominator, 24);
      assert.equal(f.mentioned.numerator, 5 + week);
      assert.equal(f.recommended.denominator, 23);
      assert.equal(f.recommended.unknownSuccessful, 1);
      assert.equal(f.recommended.excludedFailed, 1);
      assert.equal(saved.snapshot.visibility.comparisons[0].status, "matched_observed_conditions");
      assert.equal(saved.snapshot.technicalFindings.length, 11);
      assert.ok(saved.snapshot.outcomes.every(o => o.value === null));
      assert.ok(!JSON.stringify(saved.snapshot).includes(privateSentinel));
      weekly.push(saved);
    }
    // Later revisions must not rewrite the already delivered week-two snapshot.
    assert.deepEqual((await op("GET", base + `/reports/${weekly[1].id}`)).data.snapshot, weekly[1].snapshot);
    assert.equal(weekly[1].snapshot.improvements.find(i => i.slot === 1).revision, 1);
    assert.equal(weekly[5].snapshot.improvements.find(i => i.slot === 1).revision, 2);
    t.diagnostic("25 questions x 7 samples; 3 change slots with exact-revision reapproval; 6 immutable weekly reports.");

    const final = await post("reports", {
      kind: "final", periodStart: iso(start), periodEnd: iso(now),
      summary: "Fictional six-week rehearsal completed; not evidence of customer reach improvement.",
      limitations: "Invented assessments only. No AI query, real approval, publication, payment or business outcome.",
      baselineObservationIds: baselineIds, followupObservationIds: latestIds,
      improvementRevisionIds: changes.map(change => change.revisionId), outcomes: latestOutcomes,
      auditFindings: [{ auditId: audit.id, findingIds: attached.findings.map(f => f.id) }],
    });
    const finalReport = (await op("GET", base + `/reports/${final.id}`)).data;
    const sharePath = base + `/reports/${final.id}/shares`;
    const shareInput = { reviewed: true, snapshotVersion: 1, contentDigest: finalReport.contentDigest };
    await op("POST", sharePath, { ...shareInput, contentDigest: "0".repeat(64) }, {}, 409);
    const share = (await op("POST", sharePath, shareInput, {}, 201)).data;
    async function customer(method, path, headers = {}, body, expected = 200) {
      const response = await handleSharedReport(new Request(origin + "/api/v1/shared-reports/" + path, {
        method, headers: { origin, "content-type": "application/json", ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }), path.split("/"), { db, origin, secret, networkIdentity: "synthetic-customer", now: () => now });
      const result = response.status === 204 ? null : await response.json();
      assert.equal(response.status, expected, `Customer ${method}: ${result?.error?.code ?? "unexpected status"}`);
      assertContractResponse(method, "/shared-reports/" + path, response.status, result, response.headers, body);
      assert.equal(response.headers.get("cache-control"), "no-store");
      return { body: result, headers: response.headers };
    }
    await customer("GET", final.id, {}, undefined, 404);
    const exchange = await customer("POST", final.id + "/session", { authorization: `Bearer ${share.accessToken}` }, {}, 201);
    const cookie = exchange.headers.get("set-cookie").split(";")[0];
    assert.match(exchange.headers.get("set-cookie"), /Secure; HttpOnly; SameSite=Strict/);
    for (let refresh = 0; refresh < 2; refresh++) {
      const read = await customer("GET", final.id, { cookie });
      assert.deepEqual(read.body.data, finalReport.snapshot);
      for (const forbidden of [privateSentinel, "fictional@example.com", "privateEvidenceManifest", "sourceAvailability", share.accessToken]) assert.ok(!JSON.stringify(read.body).includes(forbidden));
    }
    await customer("GET", weekly[0].id, { cookie }, undefined, 404);
    const current = await op("GET", base);
    await op("PATCH", base, { status: "completed" }, { "if-match": current.etag });
    await customer("GET", final.id, { cookie });
    await op("DELETE", sharePath + "/" + share.shareId, undefined, {}, 204);
    await customer("GET", final.id, { cookie }, undefined, 404);
    await customer("GET", final.id, { authorization: `Bearer ${share.accessToken}` }, undefined, 404);
    await customer("POST", final.id + "/session", { authorization: `Bearer ${share.accessToken}` }, {}, 404);

    const expectedCounts = { cm_public_audits: 1, cm_inquiries: 1, cm_pilots: 1, cm_question_items: 25, cm_observations: 175, cm_improvements: 3, cm_improvement_revisions: 4, cm_outcomes: 12, cm_report_snapshots: 7, cm_report_shares: 1, cm_report_sessions: 1 };
    for (const [table, count] of Object.entries(expectedCounts)) assert.equal((await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n, count, table);
    assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results, []);
    t.diagnostic("Final report: reviewed digest, scoped refreshable access, private evidence excluded, closure and immediate revocation verified.");
  } finally {
    await runtime.dispose();
    await rm(directory, { recursive: true, force: true });
  }
});
