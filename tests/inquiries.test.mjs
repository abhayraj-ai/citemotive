import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Miniflare } from "miniflare";
import { handleInquiry, reserveInquiry, commitInquiry } from "../lib/server/inquiries.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";
import { opaqueId, sha256, boundedJson } from "../lib/server/http.ts";
import { inquiryConsent, inquirySchema, websiteOrigin } from "../lib/inquiry-contract.ts";

const clock = Date.UTC(2026,8,23,12);
const valid = {name:"Synthetic operator",email:"fixture@example.com",websiteUrl:"https://example.com/",challenge:"Synthetic inquiry; not a customer or sales lead.",consent:{accepted:true,textVersion:inquiryConsent.version}};
function request(body=valid,key=opaqueId(),headers={}) {
  return new Request("https://citemotive.example/api/v1/inquiries",{method:"POST",headers:{origin:"https://citemotive.example","content-type":"application/json","idempotency-key":key,...headers},body:JSON.stringify(body)});
}

test("inquiry contract rejects unsafe origin syntax, unknown fields and invalid consent", () => {
  for(const value of ["http://example.com","https://example.com/path","https://example.com?x=1","https://example.com#x","https://user:pass@example.com","https://127.0.0.1","https://2130706433","https://[::1]","https://private.local","https://example.com:443","https://example.com/../","https://foo\\bar.com"]) assert.equal(websiteOrigin(value),null,value);
  assert.equal(websiteOrigin("https://EXAMPLE.com"),"https://example.com/");
  assert.equal(inquirySchema.safeParse({...valid,admin:true}).success,false);
  assert.equal(inquirySchema.safeParse({...valid,consent:{accepted:true,textVersion:"made-up"}}).success,false);
  assert.equal(inquirySchema.safeParse({...valid,challenge:"x".repeat(2001)}).success,false);
});

test("bounded JSON counts streamed UTF-8 bytes, validates origin and encoding", async () => {
  await assert.rejects(()=>boundedJson(request(valid,opaqueId(),{origin:"https://evil.example"}),"https://citemotive.example"),e=>e.status===403);
  await assert.rejects(()=>boundedJson(request({x:"é".repeat(9000)}),"https://citemotive.example"),e=>e.status===413);
  await assert.rejects(()=>boundedJson(request(valid,opaqueId(),{"content-encoding":"gzip"}),"https://citemotive.example"),e=>e.status===415);
  const broken = new Request("https://citemotive.example",{method:"POST",headers:{origin:"https://citemotive.example","content-type":"application/json"},body:new Uint8Array([0xff])});
  await assert.rejects(()=>boundedJson(broken,"https://citemotive.example"),e=>e.status===400);
});

test("isolated real Miniflare D1 persistence and guarded writes", async t => {
  const directory = await mkdtemp(join(tmpdir(),"citemotive-inquiry-test-"));
  const options = {modules:true,script:"export default {fetch(){return new Response('isolated test')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"citemotive-synthetic"},d1Persist:directory};
  let runtime = new Miniflare(options);
  try {
    let db = await runtime.getD1Database("DB");
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),clock-1).run();
    const context = (network=opaqueId(),now=clock) => ({db,origin:"https://citemotive.example",networkIdentity:network,secret:"synthetic-test-only-secret-not-for-production",now:()=>now});
    const count = async table => (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n;
    let savedReceipt;

    await t.test("lost response replay saves exactly once and reveals only receipt",async()=>{
      const key = opaqueId(); const ctx = context();
      const first = await handleInquiry(request(valid,key),ctx);
      const data = await first.json(); assert.equal(first.status,201,JSON.stringify(data));
      assertContractResponse("POST","/inquiries",first.status,data,first.headers,valid);
      const repeated = await handleInquiry(request(valid,key),ctx);
      assert.deepEqual(await repeated.json(),data); assert.equal(repeated.status,201);
      assert.equal(await count("cm_inquiries"),1); assert.equal(await count("cm_activity_events"),2);
      assert.deepEqual(Object.keys(data.data).sort(),["receiptId","receivedAt","status"]);
      assert.match(data.data.receiptId,/^[0-9a-f]{32}$/); assert.equal(first.headers.get("cache-control"),"no-store");
      assert.ok(!JSON.stringify(data).includes(valid.email));
      savedReceipt = data.data.receiptId;
      const conflict = await handleInquiry(request({...valid,name:"Different"},key),ctx);
      assert.equal(conflict.status,409); assert.equal((await conflict.json()).error.code,"IDEMPOTENCY_CONFLICT");
    });

    await t.test("concurrent duplicates produce one resource and consistent replay",async()=>{
      const key = opaqueId(); const before = await count("cm_inquiries");
      const ctx = context(); const responses = await Promise.all([handleInquiry(request(valid,key),ctx),handleInquiry(request(valid,key),ctx)]);
      assert.ok(responses.some(r=>r.status===201)); assert.ok(responses.every(r=>[201,409].includes(r.status)));
      assert.equal(await count("cm_inquiries"),before+1);
      assert.equal((await handleInquiry(request(valid,key),ctx)).status,201);
    });

    await t.test("lease takeover fences a late former worker; no orphan inquiry or events",async()=>{
      const key = opaqueId(); const fingerprint = opaqueId();
      const first = await reserveInquiry(db,key,fingerprint,clock);
      await assert.rejects(()=>reserveInquiry(db,key,fingerprint,clock+1),e=>e.code==="REQUEST_IN_PROGRESS");
      const next = await reserveInquiry(db,key,fingerprint,clock+60001);
      assert.equal(next.lease.generation,first.lease.generation+1);
      const before = await count("cm_inquiries"); const events = await count("cm_activity_events");
      await assert.rejects(()=>commitInquiry(db,valid,first.lease,opaqueId(),clock+60002),/cm_mutation_guard/);
      assert.equal(await count("cm_inquiries"),before); assert.equal(await count("cm_activity_events"),events);
      await commitInquiry(db,valid,next.lease,opaqueId(),clock+60002);
      assert.equal(await count("cm_inquiries"),before+1);
    });

    await t.test("a final failed assertion rolls back earlier successful writes",async()=>{
      const before = await count("cm_inquiries"); const receipt = opaqueId();
      await assert.rejects(()=>db.batch([
        db.prepare("UPDATE cm_inquiries SET version=version+1 WHERE receipt_id=?").bind(savedReceipt),
        db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'mutation_assertion','inquiry',?,?,?,json_object('guardPassed',0))").bind(opaqueId(),receipt,clock,opaqueId()),
      ]),/cm_mutation_guard/);
      assert.equal((await db.prepare("SELECT version FROM cm_inquiries WHERE receipt_id=?").bind(savedReceipt).first()).version,1);
      assert.equal(await count("cm_inquiries"),before);
      for(const metadata of ['{}','{"guardPassed":null}','{"guardPassed":true}','{"guardPassed":"1"}']) {
        // SQLite JSON true has type 'true', not integer. NULL must not pass CHECK.
        await assert.rejects(()=>db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'mutation_assertion','inquiry',?,?,?,?)").bind(opaqueId(),receipt,clock,opaqueId(),metadata).run(),/cm_mutation_guard/);
      }
    });

    await t.test("quotas also apply to replay; identifiers and responses exclude contacts",async()=>{
      const network = "synthetic-network-identity"; const ctx=context(network); const key=opaqueId();
      for(let i=0;i<5;i++) assert.equal((await handleInquiry(request(valid,key),ctx)).status,201);
      const limited = await handleInquiry(request(valid,key),ctx);
      assert.equal(limited.status,429); assert.ok(Number(limited.headers.get("retry-after"))>0);
      const buckets = await db.prepare("SELECT * FROM cm_rate_limit_buckets").all();
      assert.ok(!JSON.stringify(buckets).includes(network));
      const records = await db.prepare("SELECT request_fingerprint,key_digest,response_json FROM cm_idempotency_records").all();
      assert.ok(!JSON.stringify(records).includes(valid.email));
      assert.ok(!JSON.stringify(records).includes(valid.challenge));
    });

    await t.test("missing audit and retired consent do not store inquiries",async()=>{
      const before = await count("cm_inquiries");
      assert.equal((await handleInquiry(request({...valid,auditId:opaqueId()}),context())).status,422);
      await db.prepare("UPDATE cm_consent_versions SET retired_at=? WHERE id=?").bind(clock,inquiryConsent.version).run();
      assert.equal((await handleInquiry(request(),context())).status,503);
      assert.equal(await count("cm_inquiries"),before);
      await db.prepare("UPDATE cm_consent_versions SET retired_at=NULL WHERE id=?").bind(inquiryConsent.version).run();
    });

    await t.test("expired retry records are not replayed or silently re-created",async()=>{
      const key=opaqueId(); const fingerprint=opaqueId();
      await reserveInquiry(db,key,fingerprint,clock);
      await assert.rejects(()=>reserveInquiry(db,key,fingerprint,clock+86400000),e=>e.code==="IDEMPOTENCY_EXPIRED");
    });

    await t.test("stored receipt survives a complete local runtime restart",async()=>{
      await runtime.dispose(); runtime=new Miniflare(options); db=await runtime.getD1Database("DB");
      const saved = await db.prepare("SELECT receipt_id,status FROM cm_inquiries WHERE receipt_id=?").bind(savedReceipt).first();
      assert.deepEqual(saved,{receipt_id:savedReceipt,status:"new"});
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  } finally {
    await runtime.dispose();
    // Only the exact disposable directory created by this test is removed.
    await rm(directory,{recursive:true,force:true});
  }
});
