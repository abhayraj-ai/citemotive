import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleOperator } from "../lib/server/operator-api.ts";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { saveQuestions } from "../lib/server/pilots.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";

test("operator pilot lifecycle on isolated D1",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-operator-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"operator-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB");
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const stmt of sql.split("--> statement-breakpoint").map(x=>x.trim()).filter(Boolean))await db.prepare(stmt).run();}
    let now=Date.UTC(2026,8,23,12);const origin="https://citemotive.example",secret="synthetic-operator-secret-never-production",operatorId=opaqueId();
    const context={db,identity:{issuer:"synthetic",subject:"synthetic-operator"},origin,secret,now:()=>now};
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic','synthetic-operator','Synthetic operator',1,1,?,?)").bind(operatorId,now,now).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),now-1).run();
    const inquiryRequest={name:"Synthetic buyer",email:"fixture@example.com",websiteUrl:"https://example.com/",challenge:"Synthetic test only",consent:{accepted:true,textVersion:inquiryConsent.version}};
    assert.equal((await handleInquiry(new Request(origin+"/api/v1/inquiries",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":opaqueId()},body:JSON.stringify(inquiryRequest)}),{...context,networkIdentity:"synthetic-network"})).status,201);
    const inquiryId=(await db.prepare("SELECT id FROM cm_inquiries").first()).id;
    let csrf="",pilotId="",secondPilotId="",pilotVersion=1,questionVersion=0,initialSetId="";
    const questions=Array.from({length:25},(_,i)=>({questionId:opaqueId(),text:`Synthetic buying question ${i+1}?`,intent:"evaluate",language:"en",market:"Canada",researchNotes:"Invented for a test, not actual buyer research."}));
    const agreement={agreedBy:"Synthetic customer",agreedAt:new Date(now-1).toISOString(),agreementReference:"synthetic question approval; no real customer"};
    const engagement={scopeReference:"synthetic scope",accessArrangementReference:"synthetic access",paymentArrangementReference:"synthetic arrangement; no payment",agreedStartDate:"2026-10-01",confirmedBy:"Synthetic customer",confirmedAt:new Date(now-1).toISOString()};
    async function call(method,path,body,headers={},ctx=context){
      const req=new Request(origin+"/api/v1/operator/"+path,{method,headers:{origin,"content-type":"application/json","x-csrf-token":csrf,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
      const res=await handleOperator(req,path.split("?")[0].split("/"),ctx),result=await res.json();assertContractResponse(method,"/operator/"+path,res.status,result,res.headers,body);return {status:res.status,body:result,etag:res.headers.get("etag")};
    }
    const me=await call("GET","me");assert.equal(me.status,200);csrf=me.body.data.csrfToken;

    await t.test("anonymous, unlisted, cross-origin and missing-CSRF requests fail closed",async()=>{
      for(const [method,path] of [["GET","me"],["GET","inquiries"],["GET",`inquiries/${inquiryId}`],["PATCH",`inquiries/${inquiryId}`],["GET","pilots"],["POST","pilots"],["GET",`pilots/${opaqueId()}`],["PATCH",`pilots/${opaqueId()}`],["PUT",`pilots/${opaqueId()}/question-set`],["GET",`pilots/${opaqueId()}/question-sets`]]){
        assert.equal((await call(method,path,undefined,{}, {...context,identity:null})).status,401);
        assert.equal((await call(method,path,undefined,{}, {...context,identity:{issuer:"synthetic",subject:"unlisted"}})).status,403);
      }
      assert.equal((await call("PATCH",`inquiries/${inquiryId}`,{note:"must not save"},{"if-match":'"v1"',"x-csrf-token":""})).status,403);
      assert.equal((await call("PATCH",`inquiries/${inquiryId}`,{note:"must not save"},{"if-match":'"v1"',origin:"https://evil.example"})).status,403);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_inquiry_notes").first()).n,0);
    });
    await t.test("inquiry qualification uses ETags and does not append a stale note",async()=>{
      assert.equal((await call("PATCH",`inquiries/${inquiryId}`,{note:"no precondition"})).status,428);
      assert.equal((await call("PATCH",`inquiries/${inquiryId}`,{status:"converted"},{"if-match":'"v1"'})).status,409);
      const changed=await call("PATCH",`inquiries/${inquiryId}`,{status:"qualified",note:"Synthetic qualification evidence"},{"if-match":'"v1"'});
      assert.equal(changed.status,200);assert.equal(changed.etag,'"v2"');
      assert.equal((await call("PATCH",`inquiries/${inquiryId}`,{note:"stale"},{"if-match":'"v1"'})).status,412);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_inquiry_notes").first()).n,1);
    });
    await t.test("draft pilot create, conversion and idempotent replay commit together",async()=>{
      const key=opaqueId(),input={inquiryId,customerName:"Synthetic FlowLedger",websiteUrl:"https://example.com/",scopeSummary:"25 agreed questions and at most 3 improvements; synthetic pilot."};
      const created=await call("POST","pilots",input,{"idempotency-key":key});assert.equal(created.status,201,JSON.stringify(created.body));pilotId=created.body.data.id;
      assert.deepEqual((await call("POST","pilots",input,{"idempotency-key":key})).body,created.body);
      assert.equal((await call("POST","pilots",{...input,customerName:"changed"},{"idempotency-key":key})).status,409);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_pilots").first()).n,1);
      assert.equal((await db.prepare("SELECT status FROM cm_inquiries WHERE id=?").bind(inquiryId).first()).status,"converted");
      await db.prepare("UPDATE cm_operators SET active=0 WHERE id=?").bind(operatorId).run();
      assert.equal((await call("POST","pilots",input,{"idempotency-key":key})).status,403);
      await db.prepare("UPDATE cm_operators SET active=1 WHERE id=?").bind(operatorId).run();
      secondPilotId=(await call("POST","pilots",input,{"idempotency-key":opaqueId()})).body.data.id;
    });
    await t.test("activation requires agreement and exactly 25 agreed questions",async()=>{
      assert.equal((await call("PATCH",`pilots/${pilotId}`,{status:"active"},{"if-match":'"v1"'})).status,409);
      assert.equal((await call("PUT",`pilots/${pilotId}/question-set`,{questions},{"if-match":'"q0"'})).status,428);
      for(const count of [24,26]){
        const items=count===24?questions.slice(0,24):[...questions,{...questions[0],questionId:opaqueId()}];
        assert.equal((await call("PUT",`pilots/${pilotId}/question-set`,{questions:items,agreement},{"if-none-match":"*"})).status,422);
      }
      const draft=await call("PUT",`pilots/${pilotId}/question-set`,{questions:questions.slice(0,24)},{"if-none-match":"*"});
      assert.equal(draft.status,200,JSON.stringify(draft.body));questionVersion=1;pilotVersion=2;
      assert.equal((await call("PATCH",`pilots/${pilotId}`,{status:"active",agreement:engagement},{"if-match":'"v2"'})).status,409);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_pilot_agreements").first()).n,0);
      const agreed=await call("PUT",`pilots/${pilotId}/question-set`,{questions,agreement},{"if-match":'"q1"'});
      assert.equal(agreed.status,200,JSON.stringify(agreed.body));initialSetId=agreed.body.data.id;questionVersion=2;pilotVersion=3;
      const active=await call("PATCH",`pilots/${pilotId}`,{status:"active",agreement:engagement},{"if-match":'"v3"'});
      assert.equal(active.status,200,JSON.stringify(active.body));assert.equal(active.body.data.status,"active");pilotVersion=4;
    });
    await t.test("concurrent revisions have one winner and preserve immutable earlier questions",async()=>{
      now+=1;
      const reused={questions:questions.map((q,i)=>i===0?{...q,text:"Reworded synthetic question?"}:q),agreement};
      assert.equal((await call("PUT",`pilots/${pilotId}/question-set`,reused,{"if-match":'"q2"'})).status,422);
      const inputs={questions:questions.map((q,i)=>i===0?{...q,questionId:opaqueId(),text:"Reworded synthetic question?"}:q),agreement};
      const [a,b]=await Promise.all([call("PUT",`pilots/${pilotId}/question-set`,inputs,{"if-match":'"q2"'}),call("PUT",`pilots/${pilotId}/question-set`,inputs,{"if-match":'"q2"'})]);
      assert.deepEqual([a.status,b.status].sort(),[200,412]);questionVersion=3;pilotVersion=5;
      assert.equal((await db.prepare("SELECT text FROM cm_question_items WHERE question_set_id=? AND position=1").bind(initialSetId).first()).text,questions[0].text);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_question_set_revisions WHERE pilot_id=?").bind(pilotId).first()).n,3);
      assert.equal((await call("PUT",`pilots/${pilotId}/question-set`,{questions},{"if-match":'"q3"'})).status,409);
      assert.equal((await call("PATCH",`pilots/${pilotId}`,{scopeSummary:"Changed without approval"},{"if-match":'"v5"'})).status,409);
    });
    await t.test("same-pilot foreign keys reject cross-pilot pointers and question links",async()=>{
      await assert.rejects(()=>db.prepare("UPDATE cm_pilots SET current_question_set_id=? WHERE id=?").bind(initialSetId,secondPilotId).run(),/FOREIGN KEY/);
      await assert.rejects(()=>db.prepare("INSERT INTO cm_question_items (pilot_id,question_set_id,question_id,position,text,intent,language,market,research_notes) VALUES (?,?,?,25,'x','x','en','CA','synthetic')").bind(secondPilotId,initialSetId,opaqueId()).run(),/FOREIGN KEY|UNIQUE/);
      const approval=(await db.prepare("SELECT active_agreement_id FROM cm_pilots WHERE id=?").bind(pilotId).first()).active_agreement_id;
      await assert.rejects(()=>db.prepare("UPDATE cm_pilots SET active_agreement_id=? WHERE id=?").bind(approval,secondPilotId).run(),/FOREIGN KEY/);
    });
    await t.test("history is readable with cursor/ETag and filters cannot change mid-page",async()=>{
      const first=await call("GET",`pilots/${pilotId}/question-sets?limit=1`);assert.equal(first.status,200);assert.equal(first.etag,`"q${questionVersion}"`);assert.ok(first.body.page.nextCursor);
      const next=await call("GET",`pilots/${pilotId}/question-sets?limit=1&cursor=${first.body.page.nextCursor}`);assert.equal(next.status,200);assert.notEqual(next.body.data[0].id,first.body.data[0].id);
      assert.equal((await call("GET",`pilots?cursor=${first.body.page.nextCursor}`)).status,422);
      assert.equal((await call("GET","pilots?limit=51")).status,422);
      assert.equal((await call("GET","pilots?status=draft&status=active")).status,422);
    });
    await t.test("closing a pilot makes normal updates read-only",async()=>{
      const closed=await call("PATCH",`pilots/${pilotId}`,{status:"completed"},{"if-match":`"v${pilotVersion}"`});
      assert.equal(closed.status,200);assert.ok(closed.body.data.closedAt);
      assert.equal((await call("PATCH",`pilots/${pilotId}`,{customerName:"do not overwrite"},{"if-match":`"v${pilotVersion+1}"`})).status,409);
      assert.equal((await call("PUT",`pilots/${pilotId}/question-set`,{questions,agreement},{"if-match":'"q3"'})).status,409);
    });
    await t.test("revocation after preflight still prevents the guarded mutation",async()=>{
      await db.prepare("UPDATE cm_operators SET active=0 WHERE id=?").bind(operatorId).run();
      const before=(await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(secondPilotId).first()).version;
      await assert.rejects(()=>saveQuestions(context,{id:operatorId,display_name:"Synthetic operator",version:1},secondPilotId,{questions},0,opaqueId()),e=>e.code==="OPERATOR_REQUIRED");
      assert.equal((await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(secondPilotId).first()).version,before);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_question_set_revisions WHERE pilot_id=?").bind(secondPilotId).first()).n,0);
      await db.prepare("UPDATE cm_operators SET active=1 WHERE id=?").bind(operatorId).run();
    });
    await t.test("draft scope changes invalidate approvals rather than silently retaining them",async()=>{
      assert.equal((await call("PUT",`pilots/${secondPilotId}/question-set`,{questions,agreement},{"if-none-match":"*"})).status,200);
      assert.equal((await call("PATCH",`pilots/${secondPilotId}`,{agreement:engagement},{"if-match":'"v2"'})).status,200);
      const changed=await call("PATCH",`pilots/${secondPilotId}`,{scopeSummary:"Different draft scope"},{"if-match":'"v3"'});
      assert.equal(changed.status,200);assert.equal(changed.body.data.activeAgreementId,null);assert.equal(changed.body.data.currentQuestionSetId,null);
      assert.equal((await call("PATCH",`pilots/${secondPilotId}`,{status:"active"},{"if-match":'"v4"'})).status,409);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_pilot_agreements WHERE pilot_id=?").bind(secondPilotId).first()).n,1);
    });
    await t.test("authoritative D1 session reads work and quota is enforced",async()=>{
      const primary=db.withSession("first-primary");assert.equal((await primary.prepare("SELECT status FROM cm_pilots WHERE id=?").bind(pilotId).first()).status,"completed");
      await db.prepare("UPDATE cm_rate_limit_buckets SET count=120 WHERE rule='operator_minute'").run();
      assert.equal((await call("GET","me")).status,429);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
