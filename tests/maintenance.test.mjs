import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { planMaintenance,applyMaintenance } from "../lib/server/maintenance.ts";
import { calendarYearEnd,closedPilotDeadlineSql,DAY } from "../lib/server/retention-policy.ts";
import { handleOperator } from "../lib/server/operator-api.ts";
import { readPilot,saveQuestions } from "../lib/server/pilots.ts";
import { readObservations } from "../lib/server/evidence-read.ts";
import { createObservation } from "../lib/server/evidence.ts";

test("bounded retention maintenance on isolated synthetic D1",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-maintenance-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"retention-test"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB"),journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(v=>v.trim()).filter(Boolean))await db.prepare(statement).run();}
    let now=Date.UTC(2026,8,23,12);const origin="https://citemotive.example",operatorId=opaqueId(),consentId=opaqueId();
    const context={db,environment:"isolated-synthetic",trafficDisabled:true,now:()=>now};
    const operatorContext={db,identity:{issuer:"synthetic",subject:"retention"},origin,secret:"synthetic-maintenance-secret-not-production",now:()=>now};
    const operator={id:operatorId,version:1,display_name:"Synthetic operator"};
    await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic','retention','Synthetic operator',1,1,?,?)").bind(operatorId,now,now).run();
    await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling','Synthetic wording',?,?)").bind(consentId,await sha256("Synthetic wording"),now-500*DAY).run();
    const sentinel="SYNTHETIC_PRIVATE_RAW_PAYLOAD";
    async function inquiry(age=0){const id=opaqueId(),at=now-age*DAY;await db.prepare("INSERT INTO cm_inquiries (id,receipt_id,name,email,website_origin,challenge,consent_version_id,consent_accepted_at,status,version,created_at,updated_at,last_meaningful_activity_at) VALUES (?,?,'Synthetic buyer','synthetic@example.com','https://example.com/','Synthetic scope',?,?,'new',1,?,?,?)").bind(id,opaqueId(),consentId,at,at,at,at).run();return id;}
    async function pilot(inquiryId,closedAt=null,updatedAt=now,active=false){
      const id=opaqueId(),setId=opaqueId(),questionId=opaqueId(),agreementId=opaqueId();
      await db.prepare("INSERT INTO cm_pilots (id,inquiry_id,customer_name,website_origin,scope_summary,status,version,created_at,updated_at,created_by_operator_id) VALUES (?,?,'Synthetic company','https://example.com/','Synthetic scope','draft',1,?,?,?)").bind(id,inquiryId,updatedAt,updatedAt,operatorId).run();
      await db.prepare("INSERT INTO cm_question_set_revisions (id,pilot_id,revision,agreement_status,agreed_by,agreed_at,agreement_reference,created_at,created_by_operator_id) VALUES (?,?,1,'agreed','Synthetic approver',?,'Synthetic question proof',?,?)").bind(setId,id,updatedAt,updatedAt,operatorId).run();
      await db.batch(Array.from({length:25},(_,i)=>db.prepare("INSERT INTO cm_question_items (pilot_id,question_set_id,question_id,position,text,intent,language,market,research_notes) VALUES (?,?,?,?,?,'evaluate','en','Canada','Synthetic notes')").bind(id,setId,i===0?questionId:opaqueId(),i+1,`Synthetic question ${i+1}`)));
      if(active){await db.prepare("INSERT INTO cm_pilot_agreements (id,pilot_id,revision,scope_reference,access_arrangement_reference,payment_arrangement_reference,agreed_start_date,confirmed_by,confirmed_at,created_at,created_by_operator_id) VALUES (?,?,1,'Synthetic scope','Synthetic access','No actual payment','2026-01-01','Synthetic approver',?,?,?)").bind(agreementId,id,updatedAt,updatedAt,operatorId).run();}
      await db.prepare("UPDATE cm_pilots SET status=?,closed_at=?,active_agreement_id=?,current_question_set_id=?,question_set_version=1 WHERE id=?").bind(closedAt===null?(active?"active":"draft"):"completed",closedAt,active?agreementId:null,setId,id).run();
      return {id,setId,questionId};
    }
    async function observation(p){const id=opaqueId();await db.prepare("INSERT INTO cm_observations (id,pilot_id,question_set_id,question_id,prompt_text,platform,model,collection_method,search_mode,language,market,observed_at,run_status,source_reference,response_text,mentioned,recommended,cited,created_at,created_by_operator_id) VALUES (?,?,?,?,'Synthetic question 1','Synthetic assistant',NULL,'manual_ui','disabled','en','Canada',?,'success','Synthetic evidence',?,1,0,NULL,?,?)").bind(id,p.id,p.setId,p.questionId,now-100*DAY,sentinel,now-100*DAY,operatorId).run();await db.prepare("INSERT INTO cm_observation_citations (id,pilot_id,observation_id,position,url,label) VALUES (?,?,?,1,'https://example.com/','Synthetic citation')").bind(opaqueId(),p.id,id).run();return id;}
    async function api(path){const r=await handleOperator(new Request(origin+"/api/v1/operator/"+path),path.split("/"),operatorContext);return {status:r.status,body:await r.json()};}
    const sharedInquiry=await inquiry(400),orphanInquiry=await inquiry(181);
    const expiredPilot=await pilot(sharedInquiry,now-366*DAY,now-500*DAY),retainedPilot=await pilot(sharedInquiry,null,now,true);
    const old=await pilot(await inquiry(),now-91*DAY,now-120*DAY),recent=await pilot(await inquiry(),now-89*DAY,now-120*DAY);
    const a=await observation(old),b=await observation(old),c=await observation(old),fresh=await observation(recent);
    await t.test("SQL calendar deadlines agree with UTC clamping and preserve milliseconds",async()=>{
      for(const at of [Date.UTC(2024,1,29,13,20,5,123),Date.UTC(2023,1,28,23,59,59,999),Date.UTC(2026,11,31,0,0,0,456),Date.UTC(2096,1,29)]){
        const row=await db.prepare(`SELECT ${closedPilotDeadlineSql} AS deadline FROM (SELECT ? AS closed_at) p`).bind(at).first();assert.equal(row.deadline,calendarYearEnd(at));
      }
    });
    await t.test("expiry hides ordinary reads while a retained sibling keeps its shared inquiry",async()=>{
      assert.equal((await api(`inquiries/${orphanInquiry}`)).status,404);
      assert.equal((await api(`inquiries/${sharedInquiry}`)).status,200);
      assert.equal((await api(`pilots/${expiredPilot.id}`)).status,404);
      assert.equal((await api(`pilots/${retainedPilot.id}`)).status,200);
      assert.ok(!(await api("inquiries")).body.data.some(i=>i.id===orphanInquiry));
      assert.ok(!(await api("pilots")).body.data.some(p=>p.id===expiredPilot.id));
      const plan=await planMaintenance(context,"pilot_core");assert.ok(plan.items.some(p=>p.id===expiredPilot.id));assert.ok(!plan.items.some(p=>p.id===retainedPilot.id));
      assert.ok(!(await planMaintenance(context,"inquiry_core")).items.some(i=>i.id===sharedInquiry));
      await assert.rejects(()=>applyMaintenance(context,plan),e=>e.code==="ERASURE_REVIEW_REQUIRED");
    });
    await t.test("raw expiry is enforced before physical cleanup without changing metadata",async()=>{
      const response=await readObservations(new Request(origin),operatorContext,old.id);assert.equal(response.data.length,3);
      for(const row of response.data){assert.equal(row.responseText,null);assert.deepEqual(row.citations,[]);assert.equal(row.responseAvailability,"expired_pending_purge");assert.equal(row.responsePurgedAt,null);assert.equal(row.mentioned,true);}
      assert.equal((await db.prepare("SELECT response_text FROM cm_observations WHERE id=?").bind(a).first()).response_text,sentinel);
      assert.equal((await readObservations(new Request(origin),operatorContext,recent.id)).data[0].responseText,sentinel);
      // Even inconsistent restored data must not expose payload marked purged.
      await db.prepare("UPDATE cm_observations SET response_purged_at=? WHERE id=?").bind(now,fresh).run();
      const marked=(await readObservations(new Request(origin),operatorContext,recent.id)).data[0];
      assert.equal(marked.responseText,null);assert.deepEqual(marked.citations,[]);assert.equal(marked.responseAvailability,"purged");
      await db.prepare("UPDATE cm_observations SET response_purged_at=NULL WHERE id=?").bind(fresh).run();
      await assert.rejects(()=>createObservation(operatorContext,operator,old.id,{questionSetRevision:1,questionId:old.questionId,promptText:"Synthetic question 1",platform:"Synthetic assistant",model:null,collectionMethod:"manual_ui",searchMode:"disabled",language:"en",market:"Canada",observedAt:new Date(now-100*DAY).toISOString(),runStatus:"success",sourceReference:"Synthetic correction",responseText:sentinel,citations:[],mentioned:true,recommended:false,cited:null,failureReason:null,supersedesId:a,correctionReason:"Synthetic correction"},opaqueId(),opaqueId()),e=>e.code==="RAW_EVIDENCE_EXPIRED");
    });
    await t.test("dry runs do not mutate; reviewed purge is bounded, atomic and advances pilot version only",async()=>{
      const before=await db.prepare("SELECT version,updated_at FROM cm_pilots WHERE id=?").bind(old.id).first();
      const plan=await planMaintenance(context,"raw_evidence",1);assert.equal(plan.items.length,1);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_observation_citations WHERE pilot_id=?").bind(old.id).first()).n,3);
      assert.equal((await applyMaintenance(context,plan)).completed,1);
      const after=await db.prepare("SELECT version,updated_at FROM cm_pilots WHERE id=?").bind(old.id).first();assert.equal(after.version,before.version+1);assert.equal(after.updated_at,before.updated_at);
      const row=await db.prepare("SELECT * FROM cm_observations WHERE id=?").bind(plan.items[0].id).first();assert.equal(row.response_text,null);assert.equal(row.response_purged_at,now);assert.equal(row.mentioned,1);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_observation_citations WHERE observation_id=?").bind(row.id).first()).n,0);
      assert.equal((await db.prepare("SELECT response_text FROM cm_observations WHERE id=?").bind(fresh).first()).response_text,sentinel);
      await assert.rejects(()=>applyMaintenance(context,plan),e=>e.code==="MAINTENANCE_CHANGED");
    });
    await t.test("modified plans and non-isolated runtimes cannot delete data; interrupted batches resume",async()=>{
      const plan=await planMaintenance(context,"raw_evidence",100);
      await assert.rejects(()=>applyMaintenance(context,{...plan,items:[{id:fresh,pilot_id:recent.id,closed_at:now-89*DAY}]}),e=>e.code==="MAINTENANCE_CHANGED");
      await assert.rejects(()=>applyMaintenance({...context,environment:"production"},plan),e=>e.code==="MAINTENANCE_NOT_READY");
      await assert.rejects(()=>planMaintenance(context,"raw_evidence",101),e=>e.code==="INVALID_BATCH");
      const prior=await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(old.id).first();
      const failsAfterMutation={prepare:sql=>db.prepare(sql),batch:statements=>db.batch([...statements,db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'mutation_assertion','synthetic',?,?,?,'{\"guardPassed\":0}')").bind(opaqueId(),opaqueId(),now,opaqueId())])};
      await assert.rejects(()=>applyMaintenance({...context,db:failsAfterMutation},plan),e=>e.code==="MAINTENANCE_CHANGED");
      assert.equal((await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(old.id).first()).version,prior.version);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_observation_citations WHERE pilot_id=?").bind(old.id).first()).n,2);
      let batches=0;const interrupted={prepare:sql=>db.prepare(sql),batch:statements=>{if(++batches===2)throw new Error("Synthetic interruption");return db.batch(statements);}};
      await assert.rejects(()=>applyMaintenance({...context,db:interrupted},plan),e=>e.code==="MAINTENANCE_UNCERTAIN");
      const remaining=await planMaintenance(context,"raw_evidence");assert.equal(remaining.items.length,1);assert.equal((await applyMaintenance(context,remaining)).completed,1);
      const rows=(await readObservations(new Request(origin),operatorContext,old.id)).data;assert.ok(rows.every(o=>o.responseAvailability==="purged"));
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_activity_events WHERE resource_type='maintenance'").first()).n,0);
    });
    await t.test("expiry cleanup preserves referenced consent, live leases and inquiry activity",async()=>{
      const auditId=opaqueId();await db.prepare("INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at) VALUES (?,'https://example.com/','complete',?,'synthetic','[]','[]',?)").bind(auditId,now-91*DAY,now-DAY).run();
      await db.prepare("UPDATE cm_inquiries SET audit_id=? WHERE id=?").bind(auditId,sharedInquiry).run();
      const expiredId=opaqueId(),liveLeaseId=opaqueId();
      for(const [id,state,lease] of [[expiredId,"retryable",now-1],[liveLeaseId,"reserved",now+1000]])await db.prepare("INSERT INTO cm_idempotency_records (id,scope,key_digest,request_fingerprint,state,lease_generation,lease_until,created_at,expires_at) VALUES (?,'synthetic',?,?,?,1,?,?,?)").bind(id,opaqueId(32),opaqueId(32),state,lease,now-2*DAY,now-DAY).run();
      await db.prepare("INSERT INTO cm_rate_limit_buckets (rule,subject_digest,window_start,window_end,count,expires_at) VALUES ('synthetic',?,?,?,1,?)").bind(opaqueId(32),now-2*DAY,now-DAY,now-1).run();
      const securityId=opaqueId(),inquiryEventId=opaqueId();for(const [id,type,resource] of [[securityId,"security",opaqueId()],[inquiryEventId,"inquiry",sharedInquiry]])await db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'synthetic',?,?,?,?,'{}')").bind(id,type,resource,now-91*DAY,opaqueId()).run();
      const retiredId=opaqueId(),retired=now-366*DAY;
      await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at,retired_at) VALUES (?,'inquiry_handling','Old synthetic wording',?,?,?)").bind(retiredId,opaqueId(32),retired-DAY,retired).run();
      await db.prepare("UPDATE cm_consent_versions SET retired_at=? WHERE id=?").bind(retired,consentId).run();
      for(const kind of ["audits","idempotency","rate_buckets","unlinked_activity","consent"]){const plan=await planMaintenance(context,kind);assert.ok(plan.items.length);await applyMaintenance(context,plan);}
      assert.equal((await db.prepare("SELECT audit_id FROM cm_inquiries WHERE id=?").bind(sharedInquiry).first()).audit_id,null);
      assert.ok(await db.prepare("SELECT id FROM cm_idempotency_records WHERE id=?").bind(liveLeaseId).first());assert.equal(await db.prepare("SELECT id FROM cm_idempotency_records WHERE id=?").bind(expiredId).first(),null);
      assert.ok(await db.prepare("SELECT id FROM cm_activity_events WHERE id=?").bind(inquiryEventId).first());assert.equal(await db.prepare("SELECT id FROM cm_activity_events WHERE id=?").bind(securityId).first(),null);
      assert.ok(await db.prepare("SELECT id FROM cm_consent_versions WHERE id=?").bind(consentId).first());assert.equal(await db.prepare("SELECT id FROM cm_consent_versions WHERE id=?").bind(retiredId).first(),null);
    });
    await t.test("session cleanup removes expired and parent-revoked sessions, not valid peers",async()=>{
      const reportId=opaqueId(),hash=await sha256("{}");await db.prepare("INSERT INTO cm_report_snapshots (id,pilot_id,kind,period_start,period_end,projection_schema_version,public_projection_json,private_evidence_manifest_json,content_digest,created_at,created_by_operator_id) VALUES (?,?,'weekly',?,?,1,'{}','{}',?,?,?)").bind(reportId,retainedPilot.id,now-DAY,now,hash,now,operatorId).run();
      const live=[];for(let i=0;i<3;i++){
        const share=opaqueId(),session=opaqueId(),created=i===0?now-2*DAY:now;
        await db.prepare("INSERT INTO cm_report_shares (id,pilot_id,report_id,token_hash,created_at,expires_at,reviewed_by_operator_id,reviewed_content_digest,revoked_at,revoked_by_operator_id) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(share,retainedPilot.id,reportId,opaqueId(32),created,created+7*DAY,operatorId,hash,i===1?now:null,i===1?operatorId:null).run();
        await db.prepare("INSERT INTO cm_report_sessions (id,pilot_id,report_id,share_id,session_hash,created_at,expires_at) VALUES (?,?,?,?,?,?,?)").bind(session,retainedPilot.id,reportId,share,opaqueId(32),created,created+DAY).run();if(i===2)live.push(session);
      }
      const plan=await planMaintenance(context,"sessions");assert.equal(plan.items.length,2);await applyMaintenance(context,plan);
      assert.deepEqual((await db.prepare("SELECT id FROM cm_report_sessions").all()).results.map(s=>s.id),live);
    });
    await t.test("authorized erasure denies ordinary reads, lists, corrections and races without physical deletion",async()=>{
      const deletion=opaqueId();await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'inquiry',?,'synthetic',?,?,'failed',?)").bind(deletion,sharedInquiry,now,operatorId,now+31*DAY).run();
      assert.equal((await api(`inquiries/${sharedInquiry}`)).status,404);assert.equal((await api(`pilots/${retainedPilot.id}`)).status,404);
      assert.equal((await api(`pilots/${retainedPilot.id}/observations`)).status,404);assert.equal((await api(`pilots/${retainedPilot.id}/question-sets`)).status,404);
      assert.ok(!(await api("pilots")).body.data.some(p=>p.id===retainedPilot.id));
      assert.ok(await db.prepare("SELECT id FROM cm_inquiries WHERE id=?").bind(sharedInquiry).first());
      const draft=await pilot(await inquiry());let inserted=false;
      const racing={prepare:sql=>db.prepare(sql),batch:async statements=>{if(!inserted){inserted=true;await db.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'pilot',?,'synthetic',?,?,'authorized',?)").bind(opaqueId(),draft.id,now,operatorId,now+31*DAY).run();}return db.batch(statements);}};
      await assert.rejects(()=>saveQuestions({...operatorContext,db:racing},operator,draft.id,{questions:[{questionId:opaqueId(),text:"Synthetic question",intent:"evaluate",language:"en",market:"Canada",researchNotes:"Synthetic"}]},1,opaqueId()),e=>e.code==="STALE_RESOURCE");
      assert.equal((await db.prepare("SELECT question_set_version FROM cm_pilots WHERE id=?").bind(draft.id).first()).question_set_version,1);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
