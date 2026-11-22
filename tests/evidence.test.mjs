import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { handleOperator } from "../lib/server/operator-api.ts";
import { assertContractResponse } from "./api-contract-helper.mjs";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { createEvidence } from "../lib/server/evidence-write.ts";

test("manual delivery evidence on isolated D1",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-evidence-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"evidence-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB");
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const stmt of sql.split("--> statement-breakpoint").map(x=>x.trim()).filter(Boolean))await db.prepare(stmt).run();}
    let now=Date.UTC(2026,8,23,12);const origin="https://citemotive.example",operatorId=opaqueId();
    const context={db,identity:{issuer:"synthetic",subject:"delivery-operator"},origin,secret:"synthetic-test-secret-not-production",now:()=>now};
    const operator={id:operatorId,display_name:"Synthetic operator",version:1};
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic','delivery-operator','Synthetic operator',1,1,?,?)").bind(operatorId,now,now).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),now-1).run();
    const inquiry={name:"Synthetic buyer",email:"fixture@example.com",websiteUrl:"https://example.com/",challenge:"Synthetic delivery test",consent:{accepted:true,textVersion:inquiryConsent.version}};
    assert.equal((await handleInquiry(new Request(origin+"/api/v1/inquiries",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":opaqueId()},body:JSON.stringify(inquiry)}),{...context,networkIdentity:"synthetic-network"})).status,201);
    const inquiryId=(await db.prepare("SELECT id FROM cm_inquiries").first()).id;
    let csrf="";
    async function call(method,path,body,headers={},ctx=context){
      const req=new Request(origin+"/api/v1/operator/"+path,{method,headers:{origin,"content-type":"application/json","x-csrf-token":csrf,...headers},...(body===undefined?{}:{body:JSON.stringify(body)})});
      const res=await handleOperator(req,path.split("?")[0].split("/"),ctx),result=await res.json();assertContractResponse(method,"/operator/"+path,res.status,result,res.headers,body);return {status:res.status,body:result,etag:res.headers.get("etag")};
    }
    csrf=(await call("GET","me")).body.data.csrfToken;
    const questions=Array.from({length:25},(_,i)=>({questionId:opaqueId(),text:`Synthetic question ${i+1}?`,intent:"evaluate",language:"en",market:"Canada",researchNotes:"Synthetic, not actual research"}));
    async function pilot(active){
      const created=await call("POST","pilots",{inquiryId,customerName:"Synthetic FlowLedger",websiteUrl:"https://example.com/",scopeSummary:"Synthetic scope"},{"idempotency-key":opaqueId()});assert.equal(created.status,201,JSON.stringify(created.body));
      const id=created.body.data.id;
      if(active){
        assert.equal((await call("PUT",`pilots/${id}/question-set`,{questions,agreement:{agreedBy:"Synthetic buyer",agreedAt:new Date(now-1).toISOString(),agreementReference:"Synthetic approval"}},{"if-none-match":"*"})).status,200);
        assert.equal((await call("PATCH",`pilots/${id}`,{status:"active",agreement:{scopeReference:"Synthetic scope",accessArrangementReference:"Synthetic access",paymentArrangementReference:"Synthetic only; no payment",agreedStartDate:"2026-09-23",confirmedBy:"Synthetic buyer",confirmedAt:new Date(now-1).toISOString()}},{"if-match":'"v2"'})).status,200);
      }
      return id;
    }
    const pilotId=await pilot(true),otherId=await pilot(true),draftId=await pilot(false);
    const base=`pilots/${pilotId}`;
    const observation={questionSetRevision:1,questionId:questions[0].questionId,promptText:questions[0].text,platform:"Synthetic 模型",model:null,collectionMethod:"manual_ui",searchMode:"disabled",language:"en",market:"Canada",observedAt:new Date(now-1000).toISOString(),runStatus:"success",sourceReference:"Synthetic capture, not an AI query",responseText:"Synthetic response only",citations:[{url:"https://example.com/",label:"Synthetic citation"}],mentioned:true,recommended:false,cited:null,failureReason:null};
    const outcome={periodStart:"2026-09-01T00:00:00Z",periodEnd:"2026-09-08T00:00:00Z",metric:"ai_referral_visits",value:null,sourceReference:"synthetic analytics fixture",method:"manual export",definition:"visits from the agreed referral sources",limitations:"Synthetic; not evidence of performance",missingReason:"No analytics access"};
    const improvement={pageUrl:"https://example.com/product",rationale:"Clarify supported use cases",proposedChange:"Synthetic proposed copy; not applied anywhere"};
    const post=(kind,input,key=opaqueId(),id=pilotId)=>call("POST",`pilots/${id}/${kind}`,input,{"idempotency-key":key});
    const patch=(id,version,input)=>call("PATCH",`${base}/improvements/${id}`,input,{"if-match":`"v${version}"`});
    let obsId,correctedId,outcomeId,change,approvalId,publicationId,changeVersion=1;

    await t.test("every evidence route requires an allowed operator and writes require CSRF",async()=>{
      for(const [method,path] of ["observations","outcomes","improvements"].flatMap(k=>[["GET",`${base}/${k}`],["POST",`${base}/${k}`]]).concat([["PATCH",`${base}/improvements/${opaqueId()}`]])){
        assert.equal((await call(method,path,undefined,{}, {...context,identity:null})).status,401);
        assert.equal((await call(method,path,undefined,{}, {...context,identity:{issuer:"synthetic",subject:"unlisted"}})).status,403);
        if(method!=="GET")assert.equal((await call(method,path,{}, {"x-csrf-token":""})).status,403);
      }
      assert.equal((await post("observations",observation,opaqueId(),draftId)).status,409);
      assert.equal((await call("POST",`${base}/observations`,observation)).status,400);
      assert.equal((await call("POST",`${base}/observations`,observation,{"idempotency-key":opaqueId(),origin:"https://evil.example"})).status,403);
    });
    await t.test("observations preserve separate true, false and unknown assessments and replay once",async()=>{
      const key=opaqueId(),created=await post("observations",observation,key);assert.equal(created.status,201,JSON.stringify(created.body));obsId=created.body.data.id;
      assert.deepEqual((await post("observations",observation,key)).body,created.body);
      assert.equal((await post("observations",{...observation,mentioned:false},key)).status,409);
      const list=await call("GET",`${base}/observations`);assert.equal(list.status,200,JSON.stringify(list.body));
      const r=list.body.data[0];assert.equal(r.mentioned,true);assert.equal(r.recommended,false);assert.equal(r.cited,null);assert.equal(r.model,null);assert.deepEqual(r.citations,observation.citations);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_observations").first()).n,1);
      assert.equal((await post("observations",{...observation,questionSetRevision:99})).status,422);
      assert.equal((await post("observations",{...observation,questionId:opaqueId()})).status,422);
    });
    await t.test("failed runs, bounded UTF-8 payloads, future times and unsafe evidence links are validated",async()=>{
      assert.equal((await post("observations",{...observation,runStatus:"failed",failureReason:"timeout"})).status,422);
      const failed={...observation,runStatus:"failed",mentioned:null,recommended:null,cited:null,responseText:null,citations:[],failureReason:"Synthetic timeout"};
      assert.equal((await post("observations",failed)).status,201);
      assert.equal((await post("observations",{...observation,responseText:"界".repeat(21846)})).status,422);
      assert.equal((await post("observations",{...observation,responseText:"a".repeat(131073)})).status,413);
      assert.equal((await post("observations",{...observation,observedAt:new Date(now+1).toISOString()})).status,422);
      assert.equal((await post("observations",{...observation,citations:[{url:"javascript:alert(1)"}]})).status,422);
      const unlabelled=await post("observations",{...observation,citations:[{url:"https://example.com/without-label"}]});assert.equal(unlabelled.status,201);
      const reread=await call("GET",`${base}/observations`);assert.deepEqual(reread.body.data.find(row=>row.id===unlabelled.body.data.id).citations,[{url:"https://example.com/without-label",label:null}]);
      assert.equal((await post("improvements",{...improvement,pageUrl:"https://user:password@example.com/"})).status,422);
      assert.equal((await post("observations",{...observation,unexpected:true})).status,422);
    });
    await t.test("corrections are append-only, same-pilot/question and current-head only",async()=>{
      const corrected={...observation,mentioned:false,supersedesId:obsId,correctionReason:"Synthetic review correction"};
      assert.equal((await post("observations",corrected,opaqueId(),otherId)).status,409);
      assert.equal((await post("observations",{...corrected,questionId:questions[1].questionId})).status,409);
      const responses=await Promise.all([post("observations",corrected),post("observations",corrected)]);
      assert.deepEqual(responses.map(r=>r.status).sort(),[201,409]);correctedId=responses.find(r=>r.status===201).body.data.id;
      const current=await call("GET",`${base}/observations`);assert.ok(!current.body.data.some(r=>r.id===obsId));
      assert.equal((await db.prepare("SELECT mentioned FROM cm_observations WHERE id=?").bind(obsId).first()).mentioned,1);
      const first=await call("GET",`${base}/observations?history=true&limit=1&platform=${encodeURIComponent(observation.platform)}`);assert.equal(first.status,200);assert.ok(first.body.page.nextCursor);
      const next=await call("GET",`${base}/observations?history=true&limit=1&platform=${encodeURIComponent(observation.platform)}&cursor=${first.body.page.nextCursor}`);assert.equal(next.status,200);assert.notEqual(first.body.data[0].id,next.body.data[0].id);
      assert.equal((await call("GET",`${base}/observations?history=false&cursor=${first.body.page.nextCursor}`)).status,422);
      assert.equal((await call("GET",`pilots/${otherId}/observations?history=true&cursor=${first.body.page.nextCursor}`)).status,422);
    });
    await t.test("outcomes distinguish unknown from measured zero without merging sources or periods",async()=>{
      const created=await post("outcomes",outcome);assert.equal(created.status,201,JSON.stringify(created.body));outcomeId=created.body.data.id;
      assert.equal((await post("outcomes",{...outcome,value:0})).status,422);
      assert.equal((await post("outcomes",{...outcome,value:null,missingReason:null})).status,422);
      assert.equal((await post("outcomes",{...outcome,periodEnd:outcome.periodStart})).status,422);
      const correction={...outcome,value:0,missingReason:null,supersedesId:outcomeId,correctionReason:"Synthetic export now available"};
      assert.equal((await post("outcomes",{...correction,sourceReference:"different export"})).status,409);
      assert.equal((await post("outcomes",correction)).status,201);
      const list=await call("GET",`${base}/outcomes`);assert.equal(list.status,200);assert.equal(list.body.data.length,1);assert.equal(list.body.data[0].value,0);
      const history=await call("GET",`${base}/outcomes?history=true`);assert.equal(history.body.data.length,2);assert.equal(history.body.data.find(r=>r.id===outcomeId).value,null);
    });
    await t.test("three improvement slots are durable and publication requires exact-revision approval",async()=>{
      const key=opaqueId(),created=await post("improvements",improvement,key);assert.equal(created.status,201,JSON.stringify(created.body));change=created.body.data;
      assert.deepEqual((await post("improvements",improvement,key)).body,created.body);
      assert.equal((await post("improvements",improvement)).status,201);assert.equal((await post("improvements",improvement)).status,201);
      assert.equal((await post("improvements",improvement)).status,409);
      const published={action:"publish",revisionId:change.revisionId,approvalId:opaqueId(),publishedAt:new Date(now-10).toISOString(),evidenceReference:"Synthetic publication capture; no website changed"};
      assert.equal((await patch(change.id,1,published)).status,409);
      assert.equal((await call("PATCH",`${base}/improvements/${change.id}`,published)).status,428);
      const approved=await patch(change.id,1,{action:"approve",revisionId:change.revisionId,customerApprover:"Synthetic customer",approvedAt:new Date(now-100).toISOString(),evidenceReference:"Synthetic customer approval"});
      assert.equal(approved.status,200,JSON.stringify(approved.body));approvalId=approved.body.data.evidenceId;changeVersion=2;
      assert.equal((await patch(change.id,1,{...published,approvalId})).status,412);
      assert.equal((await patch(change.id,2,{...published,approvalId,publishedAt:new Date(now-200).toISOString()})).status,422);
      const recorded=await patch(change.id,2,{...published,approvalId});assert.equal(recorded.status,200,JSON.stringify(recorded.body));publicationId=recorded.body.data.evidenceId;changeVersion=3;
      const overview=await call("GET",`${base}/improvements`);assert.equal(overview.status,200,JSON.stringify(overview.body));assert.equal(overview.body.data[0].currentRevision.state,"published");
    });
    await t.test("new proposal versions do not inherit old customer approval or publication",async()=>{
      now+=1;
      const revised=await patch(change.id,3,{action:"revise",...improvement,proposedChange:"A different synthetic proposal"});assert.equal(revised.status,200,JSON.stringify(revised.body));changeVersion=4;
      const overview=await call("GET",`${base}/improvements`);assert.equal(overview.body.data[0].currentRevision.state,"proposed");
      assert.equal((await patch(change.id,4,{action:"publish",revisionId:revised.body.data.revisionId,approvalId,publishedAt:new Date(now-1).toISOString(),evidenceReference:"Synthetic"})).status,409);
      const history=await call("GET",`${base}/improvements?view=revisions&changeId=${change.id}`);assert.equal(history.status,200,JSON.stringify(history.body));assert.equal(history.body.data.length,2);assert.equal(history.body.data.find(r=>r.id===change.revisionId).state,"published");
      assert.equal((await call("GET",`${base}/improvements?view=approvals&revisionId=${change.revisionId}`)).body.data[0].id,approvalId);
      assert.equal((await call("GET",`pilots/${otherId}/improvements?view=revisions&changeId=${change.id}`)).status,404);
      await assert.rejects(()=>db.prepare("UPDATE cm_improvements SET pilot_id=? WHERE id=?").bind(otherId,change.id).run(),/FOREIGN KEY/);
    });
    await t.test("revocation and expired reservation prevent the whole evidence transaction",async()=>{
      const before=(await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(pilotId).first()).version;
      await assert.rejects(()=>createEvidence(context,operator,pilotId,"outcome",{synthetic:"expired"},opaqueId(),opaqueId(),false,async()=>{now+=120000;return {statements:[]};}),e=>e.code==="EVIDENCE_CHANGED");
      assert.equal((await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(pilotId).first()).version,before);
      csrf=(await call("GET","me")).body.data.csrfToken;
      await assert.rejects(()=>createEvidence(context,operator,pilotId,"outcome",{synthetic:"revoked"},opaqueId(),opaqueId(),false,async()=>{await db.prepare("UPDATE cm_operators SET active=0 WHERE id=?").bind(operatorId).run();return {statements:[]};}),e=>e.code==="OPERATOR_REQUIRED");
      assert.equal((await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(pilotId).first()).version,before);
      await db.prepare("UPDATE cm_operators SET active=1 WHERE id=?").bind(operatorId).run();
    });
    await t.test("closed pilots permit corrections only and approval corrections invalidate derived publication state",async()=>{
      const p=await call("GET",base);assert.equal((await call("PATCH",base,{status:"completed"},{"if-match":p.etag})).status,200);
      assert.equal((await post("observations",observation)).status,409);
      assert.equal((await post("outcomes",outcome)).status,409);
      assert.equal((await post("improvements",improvement)).status,409);
      assert.equal((await patch(change.id,changeVersion,{action:"revise",...improvement})).status,409);
      assert.equal((await post("observations",{...observation,supersedesId:correctedId,correctionReason:"Closed pilot correction"})).status,201);
      const corrected=await patch(change.id,changeVersion,{action:"approve",revisionId:change.revisionId,customerApprover:"Corrected synthetic approver",approvedAt:new Date(now-200000).toISOString(),evidenceReference:"Corrected synthetic approval",supersedesId:approvalId,correctionReason:"Synthetic name correction"});assert.equal(corrected.status,200,JSON.stringify(corrected.body));changeVersion++;
      let history=await call("GET",`${base}/improvements?view=revisions&changeId=${change.id}`);assert.equal(history.body.data.find(r=>r.id===change.revisionId).state,"approved");
      const correctedPublication=await patch(change.id,changeVersion,{action:"publish",revisionId:change.revisionId,approvalId:corrected.body.data.evidenceId,publishedAt:new Date(now-1000).toISOString(),evidenceReference:"Corrected synthetic publication",supersedesId:publicationId,correctionReason:"Reference corrected approval"});assert.equal(correctedPublication.status,200,JSON.stringify(correctedPublication.body));
      history=await call("GET",`${base}/improvements?view=revisions&changeId=${change.id}`);assert.equal(history.body.data.find(r=>r.id===change.revisionId).state,"published");
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
