import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp,readFile,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleDemoJourney } from "../lib/server/demo-journey.ts";
import { demoPendingSchema,demoOrigins } from "../lib/demo-journey-contract.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { GET as disabledGet, POST as disabledPost } from "../app/api/demo/journey/[...path]/route.ts";

test("fixed fictional website journey uses durable records without accepting customer inputs",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-journey-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('fictional')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"journey-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB"),origin="http://127.0.0.1:5174",context={environment:"isolated-synthetic",db,origin,secret:"synthetic-journey-only-secret-not-production"};
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),Date.now()-1).run();
    async function call(parts,input,key=opaqueId(),extra={}){
      const request=new Request(origin+"/api/demo/journey/"+parts.join("/"),{method:input===undefined?"GET":"POST",headers:{origin,"content-type":"application/json","idempotency-key":key},...(input===undefined?{}:{body:JSON.stringify(input)})});
      const response=await handleDemoJourney(request,parts,{...context,...extra});return {status:response.status,body:await response.json()};
    }
    let after;
    await t.test("fixed before/after audits save, reload and replay exactly",async()=>{
      for(const [variant,passes] of [["before",1],["after",11]]){
        const key=opaqueId(),first=await call(["audits"],{variant},key);assert.equal(first.status,201);assert.equal(first.body.data.websiteUrl,demoOrigins[variant]);
        assert.equal(first.body.data.findings.filter(f=>f.result==="pass").length,passes);assert.ok(first.body.data.limitations.some(s=>s.includes("Synthetic fixture only")));
        assert.deepEqual((await call(["audits",first.body.data.id])).body.data,first.body.data);
        assert.deepEqual(await call(["audits"],{variant},key),first);if(variant==="after")after=first.body.data;
      }
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_public_audits").first()).n,2);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_activity_events WHERE action='audit_created'").first()).n,2);
    });
    await t.test("fictional inquiry is linked, fixed and repeat-safe",async()=>{
      const key=opaqueId(),first=await call(["inquiries"],{auditId:after.id},key);assert.equal(first.status,201);assert.deepEqual(await call(["inquiries"],{auditId:after.id},key),first);
      const rows=(await db.prepare("SELECT name,email,website_origin,audit_id,challenge FROM cm_inquiries").all()).results;
      assert.equal(rows.length,1);assert.equal(rows[0].audit_id,after.id);assert.equal(rows[0].email,"fictional@example.com");assert.match(rows[0].challenge,/No actual customer consent/);
    });
    await t.test("arbitrary destinations, personal fields and production mode are refused",async()=>{
      assert.equal((await call(["audits"],{variant:"after",websiteUrl:"https://private.example.com/"})).status,422);
      assert.equal((await call(["audits"],{variant:"other"})).status,422);
      assert.equal((await call(["inquiries"],{auditId:after.id,email:"personal@example.com"})).status,422);
      assert.equal((await call(["status"],undefined,opaqueId(),{environment:"production"})).status,503);
      assert.equal((await call(["inquiries"],{auditId:opaqueId()})).status,404);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_public_audits").first()).n,2);
    });
    await t.test("temporary retry contract permits only a fixed example or audit reference",()=>{
      const pending={version:1,kind:"audit",variant:"after",key:opaqueId()};assert.equal(demoPendingSchema.safeParse(pending).success,true);
      assert.equal(demoPendingSchema.safeParse({...pending,email:"personal@example.com"}).success,false);
      assert.equal(demoPendingSchema.safeParse({...pending,variant:"https://example.com"}).success,false);
      assert.equal(demoPendingSchema.safeParse({version:1,kind:"inquiry",auditId:after.id,key:opaqueId()}).success,true);
    });
    await t.test("normal Worker demo routes remain unavailable without local middleware",async()=>{
      for(const handle of [disabledGet,disabledPost]){const response=handle();assert.equal(response.status,503);assert.equal(response.headers.get("cache-control"),"no-store");assert.equal((await response.json()).error.code,"DEMO_UNAVAILABLE");}
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
