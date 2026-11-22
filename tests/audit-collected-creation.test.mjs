import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleAuditCreation } from "../lib/server/audit-creation.ts";
import { readPublicAudit, projectPublicAudit } from "../lib/server/public-audits.ts";
import { collectedAuditRow } from "../lib/server/collected-audit-storage.ts";
import { createAuditExecutionClient } from "../lib/server/audit-execution-client.ts";
import { opaqueId } from "../lib/server/http.ts";
import { homeCodes, auxiliaryCodes } from "../lib/audit-execution-contract.ts";
import { startLocalExecutionServer } from "../services/audit-executor/local-http-server.mjs";
import { openLocalAdmissionStore } from "../services/audit-executor/local-admission-store.mjs";
import { assertContractResponse, validateNamedSchema } from "./api-contract-helper.mjs";

function fixture(origin, mode = "normal") {
  const date = new Date().toISOString(), finalOrigin = mode === "redirect" ? "https://final.example.com/" : origin;
  const findings = [...homeCodes, ...auxiliaryCodes].map(id => ({ id, status: "pass", source: homeCodes.includes(id) ? "homepage" : id === "sitemap" ? "sitemap" : "robots" }));
  const sources = ["homepage", "robots", "sitemap"].map(role => {
    const url = role === "homepage" ? finalOrigin : new URL(role === "robots" ? "/robots.txt" : "/sitemap.xml", finalOrigin).href;
    return { role, requestedUrl: role === "homepage" ? origin : url, url, httpStatus: 200, observedAt: date, outcome: "fetched", redirects: role === "homepage" && mode === "redirect" ? [{from:origin,to:finalOrigin,httpStatus:302}] : [] };
  });
  if (mode === "partial") {
    for (const finding of findings) if (finding.source !== "homepage") finding.status = "unknown";
    Object.assign(sources[1], {url:null,httpStatus:null,observedAt:null,outcome:"unavailable"});
    Object.assign(sources[2], {requestedUrl:null,url:null,httpStatus:null,observedAt:null,outcome:"not_attempted"});
  }
  return { websiteUrl:origin,finalUrl:finalOrigin,checkVersion:"bounded-technical-v1",checkedAt:date,status:mode === "partial" ? "partial" : "complete",findings,sources,
    limitations:["Synthetic service result; not a customer scan."],usage:{resources:3,requests:3,decodedBytes:100} };
}

test("collected audit creation, evidence persistence and exact recovery on local D1", { timeout: 30000 }, async t => {
  const directory = await mkdtemp(join(tmpdir(), "citemotive-collected-creation-"));
  const options={modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"collected-creation-test"},d1Persist:join(directory,"d1")};
  let runtime=new Miniflare(options),db=await runtime.getD1Database("DB"),calls=0,mode="normal";
  const key=randomBytes(32),keyId="local-creation",appOrigin="https://citemotive.example",secret="synthetic-collected-creation-secret-not-production";
  const store=openLocalAdmissionStore({environment:"isolated-local",path:join(directory,"admission.sqlite")});
  const service=await startLocalExecutionServer({context:{environment:"isolated-local",keyRing:new Map([[keyId,key]]),store,execute:async origin=>{calls++;return fixture(origin,mode);}}});
  const client=createAuditExecutionClient({environment:"isolated-local",endpoint:service.endpoint,keyId,key});
  const context=extra=>({environment:"isolated-local",db,origin:appOrigin,networkIdentity:opaqueId(),secret,executionClient:client,...extra});
  const website=()=>`https://a${opaqueId()}.example.com/`;
  const count=async table=>(await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n;
  async function submit(origin,key=opaqueId(),c=context()){
    const response=await handleAuditCreation(new Request(appOrigin+"/api/v1/audits",{method:"POST",headers:{origin:appOrigin,"content-type":"application/json","idempotency-key":key},body:JSON.stringify({websiteUrl:origin})}),c);
    const body=await response.json();
    // The public route remains disabled, so its published runtime contract has
    // no 201 response yet. Validate the local success against the approved data
    // schema without falsely asserting that public POST is activated.
    if(response.status===201){const checked=validateNamedSchema("PublicAudit",body.data);assert.equal(checked.valid,true,JSON.stringify(checked.errors));assert.deepEqual(Object.keys(body).sort(),["data","requestId"]);assert.match(body.requestId,/^[a-f0-9]{32}$/);assert.equal(response.headers.get("cache-control"),"no-store");}
    else assertContractResponse("POST","/audits",response.status,body,response.headers);
    return {response,body};
  }
  try {
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
    await t.test("create/read/replay retain actual resource metadata without exposing checkpoints",async()=>{
      mode="redirect";const origin=website(),key=opaqueId(),before=calls;
      const first=await submit(origin,key);assert.equal(first.response.status,201);
      assert.equal(first.body.data.websiteUrl,origin);assert.equal(first.body.data.checkVersion,"bounded-technical-v1");
      for(const finding of first.body.data.findings){const path=homeCodes.includes(finding.code)?"/":finding.code==="sitemap"?"/sitemap.xml":"/robots.txt";
        assert.equal(finding.evidence.url,"https://final.example.com"+path);assert.equal(finding.evidence.httpStatus,200);}
      assert.deepEqual(await readPublicAudit(db,first.body.data.id,Date.now()),first.body.data);
      assert.deepEqual((await submit(origin,key)).body,first.body);assert.equal(calls,before+1);
      assert.doesNotMatch(JSON.stringify(first.body),/audit-checkpoint|nonce|issuedAt|resourceEvidence|request_fingerprint/);
      const row=await db.prepare("SELECT * FROM cm_idempotency_records WHERE resource_id=?").bind(first.body.data.id).first();
      assert.equal(row.state,"completed");assert.equal(row.response_status,201);assert.deepEqual(JSON.parse(row.response_json),first.body);
      mode="normal";
    });
    await t.test("failed final commit reuses the stable audit ID and checkpoint, without another HTTP call",async()=>{
      const origin=website(),key=opaqueId(),before=calls,audits=await count("cm_public_audits");
      const unavailable={prepare:sql=>db.prepare(sql),batch:async()=>{throw new Error("PRIVATE_COMMIT_FAILURE");}};
      const failed=await submit(origin,key,context({db:unavailable}));assert.equal(failed.response.status,503);assert.equal(await count("cm_public_audits"),audits);
      const pending=(await db.prepare("SELECT * FROM cm_idempotency_records WHERE state='retryable' ORDER BY created_at DESC LIMIT 1").first());
      assert.equal(JSON.parse(pending.response_json).phase,"result");
      const retry=await submit(origin,key);assert.equal(retry.response.status,201);assert.equal(retry.body.data.id,pending.resource_id);
      assert.equal(calls,before+1);assert.equal(await count("cm_public_audits"),audits+1);
    });
    await t.test("lost final commit acknowledgment returns the exact stored receipt",async()=>{
      const origin=website(),key=opaqueId(),before=calls,audits=await count("cm_public_audits");
      const lost={prepare:sql=>db.prepare(sql),batch:async statements=>{await db.batch(statements);throw new Error("PRIVATE_LOST_ACK");}};
      assert.equal((await submit(origin,key,context({db:lost}))).response.status,503);
      const saved=await db.prepare("SELECT response_json FROM cm_idempotency_records WHERE resource_id=(SELECT id FROM cm_public_audits WHERE website_origin=?)").bind(origin).first();
      const retry=await submit(origin,key);assert.equal(retry.response.status,201);assert.deepEqual(retry.body,JSON.parse(saved.response_json));
      assert.equal(calls,before+1);assert.equal(await count("cm_public_audits"),audits+1);
    });
    await t.test("a consumed but lost service response stays uncertain on public-key retry",async()=>{
      const origin=website(),key=opaqueId(),before=calls,audits=await count("cm_public_audits");
      const lostClient={...client,execute:async(...args)=>{await client.execute(...args);throw new Error("PRIVATE_LOST_SERVICE_RESPONSE");}};
      const first=await submit(origin,key,context({executionClient:lostClient}));assert.equal(first.body.error.code,"AUDIT_EXECUTION_UNCERTAIN");
      const retry=await submit(origin,key);assert.equal(retry.body.error.code,"AUDIT_EXECUTION_UNCERTAIN");assert.equal(retry.body.error.retryable,false);
      assert.equal(calls,before+1);assert.equal(await count("cm_public_audits"),audits);
    });
    await t.test("stale generation and changed checkpoint fence report, activity and receipt together",async()=>{
      for(const kind of ["generation","checkpoint"]){
        const origin=website(),key=opaqueId(),audits=await count("cm_public_audits"),events=await count("cm_activity_events"),before=calls;
        const racing={prepare:sql=>db.prepare(sql),batch:async statements=>{
          await db.prepare(kind==="generation"?"UPDATE cm_idempotency_records SET lease_generation=lease_generation+1 WHERE state='reserved'":"UPDATE cm_idempotency_records SET response_json='{}' WHERE state='reserved'").run();
          return db.batch(statements);
        }};
        assert.equal((await submit(origin,key,context({db:racing}))).response.status,503);
        assert.equal(await count("cm_public_audits"),audits);assert.equal(await count("cm_activity_events"),events);assert.equal(calls,before+1);
      }
    });
    await t.test("deletion racing the final commit blocks creation and later retries",async()=>{
      const origin=website(),key=opaqueId(),audits=await count("cm_public_audits"),before=calls;
      const racing={prepare:sql=>db.prepare(sql),batch:async statements=>{
        const row=await db.prepare("SELECT resource_id FROM cm_idempotency_records WHERE state='reserved' AND json_extract(response_json,'$.attempt.input.websiteUrl')=?").bind(origin).first();
        const now=Date.now();await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'audit',?,'privacy_request',?,?,'authorized',?)").bind(opaqueId(),row.resource_id,now,opaqueId(),now+86400000).run();
        return db.batch(statements);
      }};
      assert.equal((await submit(origin,key,context({db:racing}))).response.status,503);assert.equal((await submit(origin,key)).response.status,503);
      assert.equal(await count("cm_public_audits"),audits);assert.equal(calls,before+1);
    });
    await t.test("partial results retain unavailable evidence honestly and malformed stored facts fail closed",async()=>{
      mode="partial";const origin=website(),created=await submit(origin);mode="normal";assert.equal(created.response.status,201);
      const audit=created.body.data;assert.equal(audit.status,"partial");
      const robots=audit.findings.find(f=>f.code==="googlebot"),sitemap=audit.findings.find(f=>f.code==="sitemap");
      assert.equal(robots.result,"unknown");assert.equal(robots.evidence.httpStatus,null);assert.equal(robots.evidence.url,new URL("/robots.txt",origin).href);
      assert.equal(sitemap.evidence.url,origin);assert.equal(sitemap.evidence.httpStatus,null);assert.ok(audit.limitations.some(value=>value.includes("not a verified response time")));
      const row=await db.prepare("SELECT * FROM cm_public_audits WHERE id=?").bind(audit.id).first();
      for(const mutate of [findings=>{findings[0].resourceEvidence.url="https://127.0.0.1/";},findings=>{findings[0].resourceEvidence.role="sitemap";},findings=>{findings.find(f=>f.id==="sitemap").status="pass";},findings=>{findings[0].resourceEvidence.observedAt="2999-01-01T00:00:00.000Z";}]){
        const findings=JSON.parse(row.findings_json);mutate(findings);
        assert.throws(()=>projectPublicAudit({...row,findings_json:JSON.stringify(findings)},Date.now()),{code:"AUDIT_UNAVAILABLE"});
      }
      const maximum=fixture(website());maximum.limitations=Array.from({length:25},(_,i)=>`Synthetic limitation ${i}`);
      const bounded=projectPublicAudit(collectedAuditRow(opaqueId(),maximum),Date.now());assert.equal(bounded.limitations.length,25);assert.match(bounded.limitations.at(-1),/omitted/);
    });
    await t.test("checkpointed final-save retry survives runtime restart without rescanning",async()=>{
      const origin=website(),key=opaqueId(),before=calls;
      const unavailable={prepare:sql=>db.prepare(sql),batch:async()=>{throw new Error("PRIVATE_WRITE_FAILURE");}};
      assert.equal((await submit(origin,key,context({db:unavailable}))).response.status,503);
      await runtime.dispose();runtime=new Miniflare(options);db=await runtime.getD1Database("DB");
      const retry=await submit(origin,key);assert.equal(retry.response.status,201);assert.equal(calls,before+1);
      assert.deepEqual(await readPublicAudit(db,retry.body.data.id,Date.now()),retry.body.data);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await service.close();store.close();await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
