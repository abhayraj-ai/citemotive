import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleOperator } from "../lib/server/operator-api.ts";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId,sha256,digest } from "../lib/server/http.ts";
import { handleSharedReport } from "../lib/server/shared-reports.ts";
import { createReport } from "../lib/server/reports.ts";
import { reportEvidenceAvailability } from "../lib/server/report-evidence-status.ts";
import { planMaintenance,applyMaintenance } from "../lib/server/maintenance.ts";
import { evidenceStatusLabel } from "../lib/report-evidence-status.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";

test("immutable reports on isolated D1",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-report-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"report-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB"),journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(v=>v.trim()).filter(Boolean))await db.prepare(statement).run();}
    let now=Date.UTC(2026,8,23,12);const origin="https://citemotive.example",operatorId=opaqueId();
    const context={db,identity:{issuer:"synthetic",subject:"report-operator"},origin,secret:"synthetic-report-secret-not-production",reportSharingReady:true,now:()=>now};
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic','report-operator','Synthetic operator',1,1,?,?)").bind(operatorId,now,now).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),now-1).run();
    const sentinel="PRIVATE_SENTINEL_DO_NOT_SHARE",inquiry={name:"Synthetic buyer",email:"synthetic@example.com",websiteUrl:"https://example.com/",challenge:sentinel,consent:{accepted:true,textVersion:inquiryConsent.version}};
    assert.equal((await handleInquiry(new Request(origin+"/api/v1/inquiries",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":opaqueId()},body:JSON.stringify(inquiry)}),{...context,networkIdentity:"synthetic-report"})).status,201);
    const inquiryId=(await db.prepare("SELECT id FROM cm_inquiries").first()).id;let csrf="";
    async function call(method,path,body,headers={},ctx=context){const response=await handleOperator(new Request(origin+"/api/v1/operator/"+path,{method,headers:{origin,"content-type":"application/json","x-csrf-token":csrf,...headers},...(body?{body:JSON.stringify(body)}:{})}),path.split("?")[0].split("/"),ctx);const result=response.status===204?null:await response.json();assertContractResponse(method,"/operator/"+path,response.status,result,response.headers,body);return {status:response.status,body:result};}
    csrf=(await call("GET","me")).body.data.csrfToken;
    async function createPilot(){const result=await call("POST","pilots",{inquiryId,customerName:"Synthetic company",websiteUrl:"https://example.com/",scopeSummary:"Synthetic scope"},{"idempotency-key":opaqueId()});assert.equal(result.status,201);return result.body.data.id;}
    const pilotId=await createPilot(),otherId=await createPilot(),base=`pilots/${pilotId}`;
    const questions=Array.from({length:25},(_,i)=>({questionId:opaqueId(),text:`Synthetic buyer question ${i+1}`,intent:"evaluate",language:"en",market:"Canada",researchNotes:sentinel}));
    assert.equal((await call("PUT",base+"/question-set",{questions,agreement:{agreedBy:sentinel,agreedAt:new Date(now-1).toISOString(),agreementReference:sentinel}},{"if-none-match":"*"})).status,200);
    assert.equal((await call("PATCH",base,{status:"active",agreement:{scopeReference:sentinel,accessArrangementReference:sentinel,paymentArrangementReference:sentinel,agreedStartDate:"2026-09-23",confirmedBy:sentinel,confirmedAt:new Date(now-1).toISOString()}},{"if-match":'"v2"'})).status,200);
    const post=(kind,body,key=opaqueId())=>call("POST",base+"/"+kind,body,{"idempotency-key":key});
    const observation={questionSetRevision:1,questionId:questions[0].questionId,promptText:questions[0].text,platform:"Synthetic assistant",model:"Synthetic model",collectionMethod:"manual_ui",searchMode:"disabled",language:"en",market:"Canada",observedAt:"2026-09-02T00:00:00Z",runStatus:"success",sourceReference:sentinel,responseText:sentinel,citations:[],mentioned:false,recommended:null,cited:false,failureReason:null};
    const baseline=(await post("observations",observation)).body.data.id;
    const followup=(await post("observations",{...observation,observedAt:"2026-09-16T00:00:00Z",mentioned:true,cited:true})).body.data.id;
    const improvement=(await post("improvements",{pageUrl:"https://example.com/product",rationale:"Synthetic factual summary",proposedChange:"Synthetic copy"})).body.data;
    const approved=await call("PATCH",base+`/improvements/${improvement.id}`,{action:"approve",revisionId:improvement.revisionId,customerApprover:sentinel,approvedAt:"2026-09-10T00:00:00Z",evidenceReference:sentinel},{"if-match":'"v1"'});assert.equal(approved.status,200);
    const published=await call("PATCH",base+`/improvements/${improvement.id}`,{action:"publish",revisionId:improvement.revisionId,approvalId:approved.body.data.evidenceId,publishedAt:"2026-09-11T00:00:00Z",evidenceReference:sentinel},{"if-match":'"v2"'});assert.equal(published.status,200);
    const outcome=(await post("outcomes",{periodStart:"2026-09-01T00:00:00Z",periodEnd:"2026-09-20T00:00:00Z",metric:"ai_referral_visits",value:null,sourceReference:sentinel,method:"Manual analytics export",definition:"Agreed AI referral visits",limitations:"Synthetic, not causal",missingReason:"No analytics access"})).body.data.id;
    const input={kind:"final",periodStart:"2026-09-01T00:00:00Z",periodEnd:"2026-09-23T00:00:00Z",summary:"Synthetic pilot evidence report",limitations:"Synthetic test only; no actual reach improvement",baselineObservationIds:[baseline],followupObservationIds:[followup],improvementRevisionIds:[improvement.revisionId],outcomes:[{id:outcome,sourceLabel:"Customer analytics"}],auditFindings:[]};
    let reportId,originalProjection;
    await t.test("report routes are operator-only and CSRF guarded",async()=>{
      for(const [method,path] of [["POST",base+"/reports"],["GET",base+"/reports"],["GET",base+`/reports/${opaqueId()}`]]){
        assert.equal((await call(method,path,undefined,{}, {...context,identity:null})).status,401);
        assert.equal((await call(method,path,undefined,{}, {...context,identity:{issuer:"synthetic",subject:"unlisted"}})).status,403);
      }
      assert.equal((await call("POST",base+"/reports",input,{"x-csrf-token":"","idempotency-key":opaqueId()})).status,403);
      assert.equal((await call("POST",base+"/reports",input)).status,400);
    });
    await t.test("snapshot creation freezes the allowlisted projection and retries once",async()=>{
      const key=opaqueId(),created=await post("reports",input,key);assert.equal(created.status,201,JSON.stringify(created.body));reportId=created.body.data.id;
      assert.deepEqual((await post("reports",input,key)).body,created.body);
      assert.equal((await post("reports",{...input,summary:"changed"},key)).status,409);
      const detail=await call("GET",base+`/reports/${reportId}`);assert.equal(detail.status,200,JSON.stringify(detail.body));const r=detail.body.data;
      originalProjection=r.snapshot;assert.equal(r.contentDigest,await sha256(JSON.stringify(r.snapshot)));
      assert.ok(!JSON.stringify(r.snapshot).includes(sentinel));assert.ok(!JSON.stringify(r.snapshot).includes("synthetic@example.com"));
      assert.equal(r.snapshot.visibility.baseline[0].mentioned.rate,0);assert.equal(r.snapshot.visibility.followup[0].mentioned.rate,1);
      assert.equal(r.snapshot.visibility.baseline[0].recommended.rate,null);assert.equal(r.snapshot.outcomes[0].value,null);
      assert.equal(r.snapshot.improvements[0].state,"published");assert.ok(r.privateEvidenceManifest.selection.baselineObservationIds.includes(baseline));
      assert.equal(r.sourceAvailability.sources.length,4);
      assert.ok(r.sourceAvailability.sources.every(s=>s.status==="available"&&s.current===true));
      assert.ok(!JSON.stringify(r.sourceAvailability).includes(sentinel));
      assert.equal(r.sourceAvailability.sources.find(s=>s.id===baseline).rawPayload,"within_retention");
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_report_snapshots").first()).n,1);
      assert.equal((await call("GET",`pilots/${otherId}/reports/${reportId}`)).status,404);
    });
    await t.test("missing, superseded and out-of-period evidence is rejected",async()=>{
      assert.equal((await post("reports",{...input,baselineObservationIds:[opaqueId()]})).status,422);
      assert.equal((await post("reports",{...input,periodStart:"2026-09-10T00:00:00Z"})).status,422);
      assert.equal((await post("reports",{...input,periodEnd:new Date(now+1).toISOString()})).status,422);
      const correction=await post("observations",{...observation,mentioned:true,supersedesId:baseline,correctionReason:"Synthetic correction"});assert.equal(correction.status,201);
      assert.equal((await post("reports",input)).status,422);
      const saved=(await call("GET",base+`/reports/${reportId}`)).body.data;
      assert.deepEqual(saved.snapshot,originalProjection);
      assert.equal(saved.sourceAvailability.sources.find(s=>s.id===baseline).current,false);
      assert.ok(evidenceStatusLabel(saved.sourceAvailability.sources.find(s=>s.id===baseline)).includes("corrected by later evidence"));
      input.baselineObservationIds=[correction.body.data.id];
    });
    await t.test("new snapshots correct prior reports without rewriting them",async()=>{
      const correction=await post("reports",{...input,correctsReportId:reportId});assert.equal(correction.status,201,JSON.stringify(correction.body));
      assert.equal((await post("reports",{...input,correctsReportId:reportId})).status,409);
      const list=await call("GET",base+"/reports?limit=1");assert.equal(list.status,200);assert.ok(list.body.page.nextCursor);
      const next=await call("GET",base+`/reports?limit=1&cursor=${list.body.page.nextCursor}`);assert.equal(next.status,200);assert.notEqual(next.body.data[0].id,list.body.data[0].id);
      assert.equal((await call("GET",`pilots/${otherId}/reports?cursor=${list.body.page.nextCursor}`)).status,422);
      const old=await call("GET",base+`/reports/${reportId}`);assert.equal(old.body.data.correctedBy,correction.body.data.id);assert.deepEqual(old.body.data.snapshot,originalProjection);
    });
    await t.test("changes during report generation roll back the whole snapshot",async()=>{
      const before=(await db.prepare("SELECT count(*) AS n FROM cm_report_snapshots").first()).n;let intercepted=false;
      const changedDb={prepare:sql=>db.prepare(sql),batch:async statements=>{if(!intercepted){intercepted=true;await db.prepare("UPDATE cm_pilots SET version=version+1 WHERE id=?").bind(pilotId).run();}return db.batch(statements);}};
      await assert.rejects(()=>createReport({...context,db:changedDb},{id:operatorId,display_name:"Synthetic",version:1},pilotId,input,opaqueId(),opaqueId()),e=>e.code==="EVIDENCE_CHANGED");
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_report_snapshots").first()).n,before);
    });
    await t.test("historical page revisions remain selectable with their exact approval state",async()=>{
      const revised=await call("PATCH",base+`/improvements/${improvement.id}`,{action:"revise",pageUrl:"https://example.com/product",rationale:"Synthetic next version",proposedChange:"Unapproved synthetic proposal"},{"if-match":'"v3"'});assert.equal(revised.status,200);
      // The fixture clock is fixed. Equal creation times sort by opaque ID,
      // not revision number; both cursor pages must preserve exact state.
      const history=await call("GET",base+`/improvements?view=revisions&changeId=${improvement.id}&limit=1`);assert.equal(history.status,200);assert.ok(history.body.page.nextCursor);
      const prior=await call("GET",base+`/improvements?view=revisions&changeId=${improvement.id}&limit=1&cursor=${history.body.page.nextCursor}`);assert.equal(prior.status,200);assert.equal(prior.body.page.nextCursor,null);
      const rows=[...history.body.data,...prior.body.data];assert.equal(new Set(rows.map(r=>r.id)).size,2);assert.ok(rows[0].id>rows[1].id);
      assert.equal(rows.find(r=>r.revision===2).state,"proposed");assert.equal(rows.find(r=>r.revision===1).id,improvement.revisionId);assert.equal(rows.find(r=>r.revision===1).state,"published");
      const created=await post("reports",input);assert.equal(created.status,201);
      const saved=(await call("GET",base+`/reports/${created.body.data.id}`)).body.data;
      assert.equal(saved.snapshot.improvements[0].state,"published");assert.equal(saved.sourceAvailability.sources.find(s=>s.kind==="improvement").current,false);
    });
    await t.test("technical findings require an attached, unexpired audit and strip unlisted properties",async()=>{
      const auditId=opaqueId(),finding={id:"synthetic-check",label:"Synthetic technical finding",category:"Content",status:"pass",evidence:"Fictional product description present",action:"Verify against the actual product",privateExtra:sentinel};
      await db.prepare("INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at) VALUES (?,'https://example.com/','complete',?,'synthetic-v1',?,'[]',?)").bind(auditId,now-1000,JSON.stringify([finding]),now-1000+7776000000).run();
      const withAudit={...input,auditFindings:[{auditId,findingIds:[finding.id]}]};
      assert.equal((await post("reports",withAudit)).status,422);
      assert.equal((await call("GET",base)).body.data.reportableAudit,null);
      await db.prepare("UPDATE cm_inquiries SET audit_id=? WHERE id=?").bind(auditId,inquiryId).run();
      const eligible=(await call("GET",base)).body.data.reportableAudit;assert.equal(eligible.id,auditId);assert.equal(eligible.findings[0].id,finding.id);assert.ok(!JSON.stringify(eligible).includes(sentinel));
      const created=await post("reports",withAudit);assert.equal(created.status,201,JSON.stringify(created.body));
      const snapshot=(await call("GET",base+`/reports/${created.body.data.id}`)).body.data.snapshot;
      assert.equal(snapshot.technicalFindings[0].id,finding.id);assert.ok(!JSON.stringify(snapshot).includes(sentinel));
      await db.prepare("UPDATE cm_public_audits SET checked_at=?,expires_at=? WHERE id=?").bind(now-7776000001,now-1,auditId).run();
      assert.equal((await post("reports",withAudit)).status,422);
      assert.equal((await call("GET",base)).body.data.reportableAudit,null);
      const expired=(await call("GET",base+`/reports/${created.body.data.id}`)).body.data;
      assert.equal(expired.sourceAvailability.sources.find(s=>s.kind==="audit_finding").status,"expired");
      assert.deepEqual(expired.snapshot,snapshot);
      await db.prepare("DELETE FROM cm_public_audits WHERE id=?").bind(auditId).run();
      const removed=(await call("GET",base+`/reports/${created.body.data.id}`)).body.data;
      assert.equal(removed.sourceAvailability.sources.find(s=>s.kind==="audit_finding").status,"missing");
      assert.deepEqual(removed.snapshot,snapshot);assert.equal(removed.contentDigest,expired.contentDigest);
    });
    await t.test("private source status rejects invalid manifests and does not resolve another pilot's evidence",async()=>{
      const pilot={id:otherId,inquiry_id:inquiryId,closed_at:null};
      const manifest=(await call("GET",base+`/reports/${reportId}`)).body.data.privateEvidenceManifest;
      const status=await reportEvidenceAvailability(db,pilot,manifest,now);
      assert.ok(status.sources.every(s=>s.status==="missing"&&s.current===null));
      await assert.rejects(()=>reportEvidenceAvailability(db,pilot,{schemaVersion:2},now),e=>e.code==="REPORT_MANIFEST_UNAVAILABLE");
    });
    const sharedContext={db,origin,secret:context.secret,networkIdentity:"synthetic-share-reader",now:()=>now};
    async function shared(method,path,headers={},body,ctx=sharedContext){
      const response=await handleSharedReport(new Request(origin+"/api/v1/shared-reports/"+path,{method,headers:{origin,"content-type":"application/json",...headers},...(body!==undefined?{body:JSON.stringify(body)}:{})}),path.split("?")[0].split("/"),ctx);
      const result=response.status===204?null:await response.json();assertContractResponse(method,"/shared-reports/"+path,response.status,result,response.headers,body);return {status:response.status,headers:response.headers,body:result};
    }
    const sharePath=()=>base+`/reports/${reportId}/shares`;
    const issue=async()=>{const r=await call("POST",sharePath(),{reviewed:true,snapshotVersion:1,contentDigest:await sha256(JSON.stringify(originalProjection))});assert.equal(r.status,201,JSON.stringify(r.body));return r.body.data;};
    let link,sessionCookie,sessionCsrf,secondCookie;
    await t.test("reviewed seven-day shares issue once, list no secrets, and enforce operator boundaries",async()=>{
      for(const [method,path] of [["POST",sharePath()],["GET",sharePath()],["DELETE",sharePath()+`/${opaqueId()}`]]){
        assert.equal((await call(method,path,undefined,{}, {...context,identity:null})).status,401);
        assert.equal((await call(method,path,undefined,{}, {...context,identity:{issuer:"synthetic",subject:"unlisted"}})).status,403);
      }
      assert.equal((await call("POST",sharePath(),{reviewed:false,snapshotVersion:1,contentDigest:"a".repeat(64)})).status,422);
      assert.equal((await call("POST",sharePath(),{reviewed:true,snapshotVersion:1,contentDigest:"a".repeat(64)})).status,409);
      assert.equal((await call("POST",sharePath(),{reviewed:true,snapshotVersion:1,contentDigest:await sha256(JSON.stringify(originalProjection))},{},{...context,reportSharingReady:false})).body.error.code,"REPORT_ACCESS_NOT_READY");
      assert.equal((await call("POST",sharePath(),{reviewed:true,snapshotVersion:1,contentDigest:await sha256(JSON.stringify(originalProjection))},{"x-csrf-token":""})).status,403);
      link=await issue();assert.match(link.accessToken,/^[a-f0-9]{64}$/);assert.equal(Date.parse(link.expiresAt)-now,604800000);
      const stored=await db.prepare("SELECT * FROM cm_report_shares WHERE id=?").bind(link.shareId).first();assert.equal(stored.token_hash,await sha256(link.accessToken));
      const listed=await call("GET",sharePath());assert.equal(listed.status,200);assert.equal(listed.body.data[0].shareId,link.shareId);assert.ok(!JSON.stringify(listed).includes(link.accessToken));assert.ok(!JSON.stringify(listed).includes(stored.token_hash));
      assert.equal((await call("GET",`pilots/${otherId}/reports/${reportId}/shares`)).status,404);
      assert.equal((await call("DELETE",`pilots/${otherId}/reports/${reportId}/shares/${link.shareId}`)).status,404);
      const result=await shared("GET",reportId,{authorization:`Bearer ${link.accessToken}`});assert.equal(result.status,200);assert.deepEqual(result.body.data,originalProjection);assert.ok(!JSON.stringify(result.body).includes(sentinel));assert.equal(result.headers.get("cache-control"),"no-store");
      assert.ok(!JSON.stringify(result.body).includes("sourceAvailability"));assert.ok(!JSON.stringify(result.body).includes("privateEvidenceManifest"));
      for(const [id,token] of [[opaqueId(),link.accessToken],[reportId,opaqueId(32)],[reportId,""]])assert.equal((await shared("GET",id,{authorization:`Bearer ${token}`})).body.error.code,"REPORT_NOT_AVAILABLE");
    });
    await t.test("exchange creates independent hashed, scoped, fixed-lifetime cookies; reads preserve the snapshot",async()=>{
      const exchange=await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{});assert.equal(exchange.status,201,JSON.stringify(exchange.body));
      const set=exchange.headers.get("set-cookie");assert.ok(set.includes(`Path=/api/v1/shared-reports/${reportId};`));assert.ok(set.includes("Secure; HttpOnly; SameSite=Strict"));assert.ok(!set.includes("Domain="));assert.ok(set.includes("Max-Age=86400"));
      sessionCookie=set.split(";")[0];sessionCsrf=exchange.body.data.csrfToken;const secret=sessionCookie.split("=")[1];assert.notEqual(secret,link.accessToken);assert.ok(!JSON.stringify(exchange.body).includes(secret));
      assert.equal((await db.prepare("SELECT session_hash FROM cm_report_sessions").first()).session_hash,await sha256(secret));
      const read=await shared("GET",reportId,{cookie:sessionCookie});assert.equal(read.status,200);assert.deepEqual(read.body.data,originalProjection);assert.equal(read.body.meta.access.csrfToken,sessionCsrf);assert.equal(read.body.meta.access.expiresAt,exchange.body.data.expiresAt);
      assert.equal((await shared("GET",reportId,{cookie:sessionCookie,authorization:"Bearer invalid"})).status,404);
      assert.equal((await shared("GET",opaqueId(),{cookie:sessionCookie})).status,404);
      assert.equal((await shared("GET",reportId,{cookie:`${sessionCookie}; ${sessionCookie}`})).status,404);
      assert.equal((await shared("GET",reportId,{cookie:sessionCookie,origin:"https://attacker.example"})).status,403);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`,origin:"https://attacker.example"},{})).status,403);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{extra:true})).status,422);
      const another=await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{});assert.equal(another.status,201);secondCookie=another.headers.get("set-cookie").split(";")[0];
      for(const table of ["cm_report_shares","cm_report_sessions","cm_activity_events","cm_idempotency_records","cm_rate_limit_buckets"]){const rows=(await db.prepare(`SELECT * FROM ${table}`).all()).results;assert.ok(!JSON.stringify(rows).includes(secret));assert.ok(!JSON.stringify(rows).includes(link.accessToken));}
    });
    await t.test("closing access needs CSRF, is repeat-safe and affects only the presented session",async()=>{
      assert.equal((await shared("DELETE",reportId+"/session",{cookie:sessionCookie})).status,403);
      assert.equal((await shared("DELETE",reportId+"/session",{cookie:sessionCookie,"x-csrf-token":sessionCsrf,origin:"https://attacker.example"})).status,403);
      const closed=await shared("DELETE",reportId+"/session",{cookie:sessionCookie,"x-csrf-token":sessionCsrf});assert.equal(closed.status,204);assert.ok(closed.headers.get("set-cookie").includes("Max-Age=0"));
      assert.equal((await shared("GET",reportId,{cookie:sessionCookie})).status,404);assert.equal((await shared("GET",reportId,{cookie:secondCookie})).status,200);
      assert.equal((await shared("DELETE",reportId+"/session",{cookie:sessionCookie})).status,204);
    });
    await t.test("share revocation immediately denies all derived authority and is repeat-safe",async()=>{
      const other=await issue();
      assert.equal((await call("DELETE",sharePath()+`/${link.shareId}`)).status,204);
      assert.equal((await call("DELETE",sharePath()+`/${link.shareId}`)).status,204);
      assert.equal((await shared("GET",reportId,{cookie:secondCookie})).status,404);
      assert.equal((await shared("GET",reportId,{authorization:`Bearer ${link.accessToken}`})).status,404);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{})).status,404);
      assert.equal((await shared("GET",reportId,{authorization:`Bearer ${other.accessToken}`})).status,200);
      link=other;
    });
    await t.test("exchange rechecks revocation inside the insert, with no session committed",async()=>{
      const racing=await issue();const before=(await db.prepare("SELECT count(*) AS n FROM cm_report_sessions").first()).n;
      const racingDb={batch:statements=>db.batch(statements),prepare:sql=>{
        if(!sql.startsWith("INSERT INTO cm_report_sessions"))return db.prepare(sql);
        return {bind:(...args)=>({first:async()=>{await db.prepare("UPDATE cm_report_shares SET revoked_at=?,revoked_by_operator_id=? WHERE id=?").bind(now,operatorId,racing.shareId).run();return db.prepare(sql).bind(...args).first();}})};
      }};
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${racing.accessToken}`},{},{...sharedContext,db:racingDb,networkIdentity:"synthetic-race"})).status,404);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_report_sessions").first()).n,before);
    });
    await t.test("lost issuance acknowledgment exposes no retry token and can be reconciled through metadata",async()=>{
      const before=(await db.prepare("SELECT count(*) AS n FROM cm_report_shares").first()).n;
      const uncertainDb={prepare:sql=>db.prepare(sql),batch:async statements=>{const result=await db.batch(statements);if((await db.prepare("SELECT count(*) AS n FROM cm_report_shares").first()).n>before)throw new Error("synthetic lost issuance acknowledgment");return result;}};
      const result=await call("POST",sharePath(),{reviewed:true,snapshotVersion:1,contentDigest:await sha256(JSON.stringify(originalProjection))},{},{...context,db:uncertainDb});
      assert.equal(result.status,503);assert.equal(result.body.error.code,"SHARE_ISSUANCE_UNCERTAIN");assert.equal(result.body.error.retryable,false);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_report_shares").first()).n,before+1);
      const metadata=await call("GET",sharePath());assert.equal(metadata.status,200);assert.ok(!JSON.stringify(metadata).includes("accessToken"));
    });
    await t.test("exchange/read limits are bounded and never persist network identity",async()=>{
      const ctx={...sharedContext,networkIdentity:"SYNTHETIC_RAW_NETWORK_SENTINEL"};
      for(let i=0;i<10;i++)assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{},ctx)).status,201);
      const denied=await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{},ctx);assert.equal(denied.status,429);assert.ok(Number(denied.headers.get("retry-after"))>0);
      for(let i=0;i<60;i++)assert.equal((await shared("GET",reportId,{authorization:`Bearer ${link.accessToken}`},undefined,ctx)).status,200);
      assert.equal((await shared("GET",reportId,{authorization:`Bearer ${link.accessToken}`},undefined,ctx)).status,429);
      const start=Math.floor(now/3600000)*3600000;
      const shareHash=await digest(context.secret,JSON.stringify(["quota","report_exchange_share_hour",start,link.shareId]));
      await db.prepare("UPDATE cm_rate_limit_buckets SET count=29 WHERE rule='report_exchange_share_hour' AND subject_digest=?").bind(shareHash).run();
      const fresh={...sharedContext,networkIdentity:"synthetic-share-quota"};
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{},fresh)).status,201);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{},fresh)).status,429);
      await db.prepare("UPDATE cm_rate_limit_buckets SET count=999 WHERE rule='report_exchange_global_day'").run();
      const newShare=await issue();assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${newShare.accessToken}`},{},fresh)).status,201);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${newShare.accessToken}`},{},fresh)).status,429);
      assert.ok(!JSON.stringify((await db.prepare("SELECT * FROM cm_rate_limit_buckets").all()).results).includes(ctx.networkIdentity));
      assert.equal((await shared("GET",reportId,{},undefined,{...sharedContext,networkIdentity:""})).status,503);
    });
    await t.test("session and share time limits do not renew on reads",async()=>{
      now+=86400000;csrf=(await call("GET","me")).body.data.csrfToken;
      const exchange=await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{});assert.equal(exchange.status,201);
      const c=exchange.headers.get("set-cookie").split(";")[0],expiry=exchange.body.data.expiresAt;
      now+=86399999;assert.equal((await shared("GET",reportId,{cookie:c})).body.meta.access.expiresAt,expiry);
      now++;assert.equal((await shared("GET",reportId,{cookie:c})).status,404);
      now=Date.parse(link.expiresAt)-1000;
      const near=await shared("POST",reportId+"/session",{authorization:`Bearer ${link.accessToken}`},{});assert.equal(near.status,201);assert.equal(near.body.data.expiresAt,link.expiresAt);assert.ok(near.headers.get("set-cookie").includes("Max-Age=1"));
      now+=1000;assert.equal((await shared("GET",reportId,{cookie:near.headers.get("set-cookie").split(";")[0]})).status,404);assert.equal((await shared("GET",reportId,{authorization:`Bearer ${link.accessToken}`})).status,404);
      csrf=(await call("GET","me")).body.data.csrfToken;
    });
    await t.test("authorized erasure and calendar retention deny report access before physical cleanup",async()=>{
      const currentShare=await issue();
      const deletionId=opaqueId();await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'report',?,'synthetic',?,?,'authorized',?)").bind(deletionId,reportId,now,operatorId,now+86400000).run();
      assert.equal((await call("GET",base+`/reports/${reportId}`)).status,404);
      assert.equal((await shared("GET",reportId,{authorization:`Bearer ${currentShare.accessToken}`})).status,404);
      assert.equal((await shared("POST",reportId+"/session",{authorization:`Bearer ${currentShare.accessToken}`},{})).status,404);
      assert.ok(!(await call("GET",base+"/reports")).body.data.some(r=>r.id===reportId));
      const p=(await call("GET",base)).body.data;
      assert.equal((await call("PATCH",base,{status:"completed"},{"if-match":`"v${p.version}"`})).status,200);
      assert.equal((await post("reports",input)).status,409);
      const closure=now,retentionDate=new Date(closure);retentionDate.setUTCFullYear(retentionDate.getUTCFullYear()+1);const retentionEnd=retentionDate.getTime();
      const retainedReport=(await call("GET",base+"/reports")).body.data[0];
      const beforePurge=(await call("GET",base+`/reports/${retainedReport.id}`)).body.data;
      now=closure+90*86400000;
      const expiredRaw=(await call("GET",base+`/reports/${retainedReport.id}`)).body.data;
      assert.ok(expiredRaw.sourceAvailability.sources.filter(s=>s.kind==="observation").every(s=>s.rawPayload==="expired_pending_purge"));
      const maintenance={db,environment:"isolated-synthetic",trafficDisabled:true,now:()=>now};
      await applyMaintenance(maintenance,await planMaintenance(maintenance,"raw_evidence",100));
      const purged=(await call("GET",base+`/reports/${retainedReport.id}`)).body.data;
      assert.ok(purged.sourceAvailability.sources.filter(s=>s.kind==="observation").every(s=>s.status==="available"&&s.rawPayload==="purged"));
      assert.deepEqual(purged.snapshot,beforePurge.snapshot);assert.deepEqual(purged.privateEvidenceManifest,beforePurge.privateEvidenceManifest);assert.equal(purged.contentDigest,beforePurge.contentDigest);
      now=retentionEnd-5000;csrf=(await call("GET","me")).body.data.csrfToken;
      const remaining=(await call("GET",base+"/reports")).body.data[0];
      const nearShare=await call("POST",base+`/reports/${remaining.id}/shares`,{reviewed:true,snapshotVersion:1,contentDigest:remaining.contentDigest});assert.equal(nearShare.status,201);
      const nearSession=await shared("POST",remaining.id+"/session",{authorization:`Bearer ${nearShare.body.data.accessToken}`},{});assert.equal(nearSession.status,201);assert.equal(Date.parse(nearSession.body.data.expiresAt),retentionEnd);
      now=retentionEnd;
      assert.equal((await shared("GET",remaining.id,{cookie:nearSession.headers.get("set-cookie").split(";")[0]})).status,404);
      assert.equal((await shared("GET",remaining.id,{authorization:`Bearer ${nearShare.body.data.accessToken}`})).status,404);
      now=Date.UTC(2027,9,1,12);csrf=(await call("GET","me")).body.data.csrfToken;
      assert.equal((await call("GET",base+"/reports")).status,404);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
