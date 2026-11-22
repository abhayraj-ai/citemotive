import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handlePublicAudit } from "../lib/server/public-audits.ts";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";

test("saved public audits and inquiry association on isolated D1",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-public-audit-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"audit-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB"),now=Date.UTC(2026,8,23,12),id=opaqueId(),origin="https://citemotive.example",sentinel="PRIVATE_RAW_SNIPPET_NEVER_PUBLIC";
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
    const stored=[{id:"title",status:"pass",evidence:sentinel,label:sentinel,action:sentinel,rawHtml:sentinel},{id:"sitemap",status:"unknown",privateNote:sentinel}];
    await db.prepare("INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at) VALUES (?,'https://example.com/','partial',?,'synthetic-read-v1',?,'[\"Synthetic fixture, not a customer result.\"]',?)").bind(id,now,JSON.stringify(stored),now+90*86400000).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),now-1).run();
    const context=(overrides={})=>({db,networkIdentity:opaqueId(),secret:"synthetic-public-audit-secret-not-production",now:()=>now,...overrides});
    async function read(auditId=id,ctx=context(),query=""){
      const response=await handlePublicAudit(new Request(`${origin}/api/v1/audits/${auditId}${query}`),auditId,ctx),body=await response.json();
      assertContractResponse("GET",`/audits/${auditId}`,response.status,body,response.headers);return {response,body};
    }
    async function inquire(auditId=id,websiteUrl="https://example.com/",ctx=context()){
      const input={name:"Synthetic buyer",email:"synthetic@example.com",websiteUrl,challenge:"Synthetic inquiry only",consent:{accepted:true,textVersion:inquiryConsent.version},auditId};
      const response=await handleInquiry(new Request(origin+"/api/v1/inquiries",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":opaqueId()},body:JSON.stringify(input)}),{...ctx,origin});
      return {response,body:await response.json()};
    }
    await t.test("public allowlist preserves partial/unknown without leaking stored snippets",async()=>{
      const {response,body}=await read();assert.equal(response.status,200);assert.equal(body.data.status,"partial");assert.equal(body.data.findings[1].result,"unknown");
      assert.equal(body.data.findings[0].evidence.httpStatus,null);assert.ok(!JSON.stringify(body).includes(sentinel));
      assert.equal(response.headers.get("referrer-policy"),"no-referrer");assert.equal(response.headers.get("x-robots-tag"),"noindex, nofollow");
      assert.deepEqual((await read()).body.data,body.data);
      const accepted=await inquire();assert.equal(accepted.response.status,201);
      assert.equal((await db.prepare("SELECT audit_id FROM cm_inquiries WHERE receipt_id=?").bind(accepted.body.data.receiptId).first()).audit_id,id);
      const mismatch=await inquire(id,"https://different.example.com/");assert.equal(mismatch.response.status,422);assert.equal(mismatch.body.error.code,"INVALID_AUDIT");
    });
    await t.test("missing, malformed, expired and erased IDs have the same unavailable result",async()=>{
      const missing=await read(opaqueId()),malformed=await read("bad"),expired=await read(id,context({now:()=>now+90*86400000}));
      for(const result of [missing,malformed,expired]){assert.equal(result.response.status,404);assert.deepEqual(result.body.error,missing.body.error);}
      const obligation=opaqueId();await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'audit',?,'privacy_request',?,?,'authorized',?)").bind(obligation,id,now,opaqueId(),now+86400000).run();
      const erased=await read();assert.equal(erased.response.status,404);assert.deepEqual(erased.body.error,missing.body.error);
      assert.equal((await inquire()).response.status,422);
      await db.prepare("DELETE FROM cm_deletion_records WHERE id=?").bind(obligation).run();
    });
    await t.test("an erasure racing inquiry insertion rolls back the entire submission",async()=>{
      const obligation=opaqueId(),before=(await db.prepare("SELECT count(*) AS n FROM cm_inquiries").first()).n;
      const racing={prepare:sql=>db.prepare(sql),batch:async statements=>{await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'audit',?,'privacy_request',?,?,'authorized',?)").bind(obligation,id,now,opaqueId(),now+86400000).run();return db.batch(statements);}};
      assert.equal((await inquire(id,"https://example.com/",context({db:racing}))).response.status,503);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_inquiries").first()).n,before);
      await db.prepare("DELETE FROM cm_deletion_records WHERE id=?").bind(obligation).run();
    });
    await t.test("quota is enforced across IDs without retaining network identity",async()=>{
      const network="SYNTHETIC_NETWORK_ID_DO_NOT_STORE",ctx=context({networkIdentity:network});
      for(let i=0;i<60;i++)assert.equal((await read(i%2?id:opaqueId(),ctx)).response.status,i%2?200:404);
      const denied=await read(id,ctx);assert.equal(denied.response.status,429);assert.equal(denied.response.headers.get("retry-after"),"60");
      assert.ok(!JSON.stringify((await db.prepare("SELECT * FROM cm_rate_limit_buckets").all()).results).includes(network));
      assert.equal((await read(id,context({secret:"short"}))).response.status,503);
      assert.equal((await read(id,context(),"?raw=true")).response.status,400);
    });
    await t.test("corrupt or unsupported findings fail safely instead of inventing a report",async()=>{
      for(const value of [[{id:"unsupported",status:"pass"}],[{id:"title",status:"pass"},{id:"title",status:"review"}],[]]){
        await db.prepare("UPDATE cm_public_audits SET findings_json=? WHERE id=?").bind(JSON.stringify(value),id).run();assert.equal((await read()).response.status,503);
      }
      await db.prepare("UPDATE cm_public_audits SET findings_json=? WHERE id=?").bind(JSON.stringify(stored),id).run();
      const broken=context({db:{prepare(){throw new Error(sentinel);}}});const unavailable=await read(id,broken);assert.equal(unavailable.response.status,503);assert.ok(!JSON.stringify(unavailable.body).includes(sentinel));
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
