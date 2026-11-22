import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleAuditCreation } from "../lib/server/audit-creation.ts";
import { readPublicAudit } from "../lib/server/public-audits.ts";
import { analyzeHtml } from "../lib/audit-core.ts";
import { demoFixtures } from "../lib/demo-fixtures.ts";
import { opaqueId,digest } from "../lib/server/http.ts";
import { validateNamedSchema } from "./api-contract-helper.mjs";

test("isolated synthetic audit creation, persistence and retry lifecycle",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-audit-create-"));
  const options={modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"audit-creation-test"},d1Persist:directory};
  let runtime=new Miniflare(options),db=await runtime.getD1Database("DB");
  try{
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
    const now=Date.UTC(2026,8,23,12),origin="https://citemotive.example",secret="synthetic-audit-creation-secret-not-production";
    const website=()=>`https://a${opaqueId()}.example.com/`;
    const fixture=demoFixtures.after;
    let scans=0;
    async function run(url,signal){scans++;assert.equal(signal.aborted,false);return JSON.stringify({findings:analyzeHtml(fixture.html,{status:200,text:fixture.robots},{status:200,text:fixture.sitemap},url).map(({id,status})=>({id,status}))});}
    const context=(overrides={})=>({db,origin,secret,networkIdentity:opaqueId(),environment:"isolated-synthetic",scanner:{kind:"synthetic-fixtures",run},now:()=>now,...overrides});
    const count=async(table,where="1=1")=>(await db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).first()).n;
    async function submit(url,key=opaqueId(),c=context(),changes={}){
      const response=await handleAuditCreation(new Request(origin+"/api/v1/audits",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":key,...changes.headers},body:JSON.stringify(changes.body??{websiteUrl:url})}),c),body=await response.json();
      assert.equal(response.headers.get("cache-control"),"no-store");
      assert.equal(validateNamedSchema(response.status===201?"PublicAudit":"Error",response.status===201?body.data:body).valid,true,JSON.stringify(body));
      return {response,body};
    }
    await t.test("normalized input produces a saved fixture audit and exact replay without a second scan",async()=>{
      const url=website(),key=opaqueId(),ctx=context(),before=scans;
      const first=await submit(url.toUpperCase(),key,ctx);assert.equal(first.response.status,201);assert.equal(first.body.data.websiteUrl,url);
      assert.equal(first.body.data.status,"complete");assert.equal(first.body.data.findings.length,11);assert.equal(first.body.data.findings.filter(f=>f.result==="pass").length,11);
      assert.equal(Date.parse(first.body.data.expiresAt)-Date.parse(first.body.data.checkedAt),90*86400000);
      const retry=await submit(url,key,ctx);assert.equal(retry.response.status,201);assert.deepEqual(retry.body,first.body);assert.equal(scans,before+1);
      assert.deepEqual(await readPublicAudit(db,first.body.data.id,now),first.body.data);
      const events=(await db.prepare("SELECT action,metadata_json FROM cm_activity_events WHERE resource_id=?").bind(first.body.data.id).all()).results;
      assert.deepEqual(events,[{action:"audit_created",metadata_json:'{"status":"complete","findings":11}'}]);
      assert.equal(await count("cm_activity_events","action='mutation_assertion'"),0);
      const stored=await db.prepare("SELECT findings_json,limitations_json FROM cm_public_audits WHERE id=?").bind(first.body.data.id).first();
      assert.ok(!JSON.stringify(stored).includes("<!doctype"));assert.ok(stored.limitations_json.includes("Synthetic fixture only"));
    });
    await t.test("concurrent duplicate stays in progress while the original owns the lease",async()=>{
      const url=website(),key=opaqueId();let release,entered;
      const ready=new Promise(resolve=>{entered=resolve;}),gate=new Promise(resolve=>{release=resolve;});let calls=0;
      const ctx=context({scanner:{kind:"synthetic-fixtures",run:async(...args)=>{calls++;entered();await gate;return run(...args);}}});
      const first=submit(url,key,ctx);await ready;
      try{const second=await submit(url,key,ctx);assert.equal(second.response.status,409);assert.equal(second.body.error.code,"REQUEST_IN_PROGRESS");}
      finally{release();}
      assert.equal((await first).response.status,201);assert.equal(calls,1);
    });
    await t.test("invalid requests and changed-key bodies do not trigger additional scans",async()=>{
      const before=scans;
      for(const url of ["http://example.com/","https://example.com/path","https://127.0.0.1/","https://private.local/"]){assert.equal((await submit(url)).response.status,422);}
      assert.equal((await submit(website(),opaqueId(),context(),{body:{websiteUrl:website(),raw:true}})).response.status,422);
      assert.equal((await submit(website(),"bad")).response.status,400);
      assert.equal((await submit(website(),opaqueId(),context(),{headers:{origin:"https://evil.example"}})).response.status,403);
      assert.equal((await submit(website(),opaqueId(),context({environment:"production"}))).response.status,503);
      assert.equal((await submit(website(),opaqueId(),context({maxScanMs:20001}))).response.status,503);
      assert.equal(scans,before);
      const key=opaqueId(),ctx=context();assert.equal((await submit(website(),key,ctx)).response.status,201);
      const changed=await submit(website(),key,ctx);assert.equal(changed.response.status,409);assert.equal(changed.body.error.code,"IDEMPOTENCY_CONFLICT");assert.equal(scans,before+1);
    });
    await t.test("lost commit acknowledgment retains the receipt and retries without duplication",async()=>{
      const url=website(),key=opaqueId(),before=await count("cm_public_audits"),calls=scans;
      const lost={prepare:sql=>db.prepare(sql),batch:async statements=>{await db.batch(statements);throw new Error("Synthetic lost acknowledgment");}};
      assert.equal((await submit(url,key,context({db:lost}))).response.status,503);
      assert.equal(await count("cm_public_audits"),before+1);
      assert.equal((await submit(url,key)).response.status,201);assert.equal(await count("cm_public_audits"),before+1);assert.equal(scans,calls+1);
    });
    await t.test("a replaced lease fences the entire old commit including its activity event",async()=>{
      const before=await count("cm_public_audits"),events=await count("cm_activity_events");
      const replaced={prepare:sql=>db.prepare(sql),batch:async statements=>{
        await db.prepare("UPDATE cm_idempotency_records SET lease_generation=lease_generation+1 WHERE scope='POST:/api/v1/audits' AND state='reserved'").run();return db.batch(statements);
      }};
      assert.equal((await submit(website(),opaqueId(),context({db:replaced}))).response.status,503);
      assert.equal(await count("cm_public_audits"),before);assert.equal(await count("cm_activity_events"),events);
      assert.equal(await count("cm_idempotency_records","state='reserved' AND lease_generation=2"),1);
    });
    await t.test("failure before commit can retry the same key without leaving an orphan audit",async()=>{
      const before=await count("cm_public_audits"),url=website(),key=opaqueId(),calls=scans;
      const unavailable={prepare:sql=>db.prepare(sql),batch:async()=>{throw new Error("Synthetic database write outage");}};
      assert.equal((await submit(url,key,context({db:unavailable}))).response.status,503);
      assert.equal(await count("cm_public_audits"),before);
      assert.equal((await submit(url,key)).response.status,201);assert.equal(await count("cm_public_audits"),before+1);assert.equal(scans,calls+2);
    });
    await t.test("deadlines abort cooperative work and reject elapsed or unusable results without a report",async()=>{
      const before=await count("cm_public_audits");let cancelled=false;
      const never=context({maxScanMs:10,scanner:{kind:"synthetic-fixtures",run:async(_,signal)=>{signal.addEventListener("abort",()=>{cancelled=true;});return new Promise(()=>{});}}});
      const timed=await submit(website(),opaqueId(),never);assert.equal(timed.response.status,504);assert.equal(timed.body.error.code,"AUDIT_TIMEOUT");assert.ok(cancelled);
      let ticks=0;const elapsed=await submit(website(),opaqueId(),context({monotonicNow:()=>ticks++?20000:0}));assert.equal(elapsed.response.status,504);
      for(const raw of ["bad-json","é".repeat(32769),JSON.stringify({findings:[{id:"title",status:"unknown"}]}),JSON.stringify({findings:[{id:"title",status:"pass"},{id:"title",status:"review"}]}),JSON.stringify({findings:[{id:"unsupported",status:"pass"}]}),JSON.stringify({findings:[{id:"title",status:"pass",rawHtml:"PRIVATE"}]})]){
        const reply=await submit(website(),opaqueId(),context({scanner:{kind:"synthetic-fixtures",run:async()=>raw}}));assert.equal(reply.response.status,503);assert.ok(!JSON.stringify(reply.body).includes("PRIVATE"));
      }
      assert.equal(await count("cm_public_audits"),before);
    });
    await t.test("partial results fill unfinished checks as unknown and erased reports cannot replay",async()=>{
      const key=opaqueId(),url=website(),ctx=context({scanner:{kind:"synthetic-fixtures",run:async()=>JSON.stringify({findings:[{id:"title",status:"review"}]})}});
      const saved=await submit(url,key,ctx);assert.equal(saved.response.status,201);assert.equal(saved.body.data.status,"partial");assert.equal(saved.body.data.findings.filter(f=>f.result==="unknown").length,10);
      await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'audit',?,'privacy_request',?,?,'authorized',?)").bind(opaqueId(),saved.body.data.id,now,opaqueId(),now+86400000).run();
      const replay=await submit(url,key,ctx);assert.equal(replay.response.status,404);assert.equal(replay.body.error.code,"AUDIT_NOT_AVAILABLE");
    });
    await t.test("saved audit survives a database runtime restart",async()=>{
      const url=website(),key=opaqueId(),first=await submit(url,key);assert.equal(first.response.status,201);
      await runtime.dispose();runtime=new Miniflare(options);db=await runtime.getD1Database("DB");
      assert.deepEqual((await submit(url,key)).body,first.body);
    });
    await t.test("origin, network and global allowances bound retries without raw network identifiers",async()=>{
      const url=website(),key=opaqueId(),ctx=context(),first=await submit(url,key,ctx);assert.equal(first.response.status,201);assert.equal((await submit(url,key,ctx)).response.status,201);
      const blocked=await submit(url,key,ctx);assert.equal(blocked.response.status,429);assert.equal(blocked.response.headers.get("retry-after"),"3600");
      const network="SYNTHETIC_NETWORK_NEVER_STORE",net=context({networkIdentity:network});for(let i=0;i<5;i++)assert.equal((await submit(website(),opaqueId(),net)).response.status,201);
      assert.equal((await submit(website(),opaqueId(),net)).response.status,429);
      assert.ok(!JSON.stringify((await db.prepare("SELECT * FROM cm_rate_limit_buckets").all()).results).includes(network));
      const start=Math.floor(now/86400000)*86400000,subject=await digest(secret,JSON.stringify(["quota","audit_global_day",start,"global"]));
      await db.prepare("UPDATE cm_rate_limit_buckets SET count=99 WHERE rule='audit_global_day' AND subject_digest=? AND window_start=?").bind(subject,start).run();
      assert.equal((await submit(website())).response.status,201);assert.equal((await submit(website())).response.status,429);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
