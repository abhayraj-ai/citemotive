import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { Miniflare } from "miniflare";
import { opaqueId,sha256 } from "../lib/server/http.ts";
import { planErasure,authorizeErasure,stepErasure,replayErasureLedgerPage,invalidateRestoredAuthority,reconcileRestoredInquiryChildren } from "../lib/server/erasure.ts";
import { createRecoveryRun } from "../lib/server/recovery.ts";
import { readPilot } from "../lib/server/pilots.ts";
import { requireRetainedInquiry,DAY } from "../lib/server/retention-policy.ts";

test("scoped erasure and independent-ledger restore rehearsal",async t=>{
  const directory=await mkdtemp(join(tmpdir(),"citemotive-erasure-test-"));
  const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"app",LEDGER:"independent",RESTORED:"restored"},d1Persist:directory});
  try{
    const db=await runtime.getD1Database("DB"),ledger=await runtime.getD1Database("LEDGER"),restored=await runtime.getD1Database("RESTORED");
    const journal=JSON.parse(await readFile(new URL("../drizzle/meta/_journal.json",import.meta.url),"utf8"));
    for(const entry of journal.entries){const sql=await readFile(new URL(`../drizzle/${entry.tag}.sql`,import.meta.url),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(v=>v.trim()).filter(Boolean)){await db.prepare(statement).run();await restored.prepare(statement).run();if(statement.startsWith("CREATE TABLE `cm_deletion_records`"))await ledger.prepare(statement).run();}}
    let now=Date.UTC(2026,8,23,12);const authority=opaqueId(),consent=opaqueId(),inquiry=opaqueId(),sentinel="SYNTHETIC_ERASURE_PRIVATE_PAYLOAD";
    const c={db,ledger,environment:"isolated-synthetic",trafficDisabled:true,authority,now:()=>now};
    async function insert(table,row){const keys=Object.keys(row);await db.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(()=>"?").join(",")})`).bind(...Object.values(row)).run();}
    await insert("cm_operators",{id:authority,identity_issuer:"synthetic",identity_subject:"erasure",display_name:"Synthetic operator",active:1,version:1,created_at:now,updated_at:now});
    await insert("cm_consent_versions",{id:consent,purpose:"inquiry_handling",text:"Synthetic wording",text_digest:await sha256("Synthetic wording"),published_at:now});
    await insert("cm_inquiries",{id:inquiry,receipt_id:opaqueId(),name:sentinel,email:"synthetic@example.com",website_origin:"https://example.com/",challenge:sentinel,consent_version_id:consent,consent_accepted_at:now,status:"converted",version:1,created_at:now,updated_at:now,last_meaningful_activity_at:now});
    let previousNote=null;for(let n=0;n<3;n++){const id=opaqueId();await insert("cm_inquiry_notes",{id,inquiry_id:inquiry,note:sentinel,supersedes_note_id:previousNote,created_at:now,created_by_operator_id:authority});previousNote=id;}
    async function seedPilot(){
      const id=opaqueId(),set=opaqueId(),question=opaqueId(),agreement=opaqueId();
      await insert("cm_pilots",{id,inquiry_id:inquiry,customer_name:sentinel,website_origin:"https://example.com/",scope_summary:sentinel,status:"draft",version:1,created_at:now,updated_at:now,created_by_operator_id:authority});
      await insert("cm_question_set_revisions",{id:set,pilot_id:id,revision:1,agreement_status:"agreed",agreed_by:sentinel,agreed_at:now,agreement_reference:sentinel,created_at:now,created_by_operator_id:authority});
      for(let p=1;p<=25;p++)await insert("cm_question_items",{pilot_id:id,question_set_id:set,question_id:p===1?question:opaqueId(),position:p,text:sentinel,intent:"evaluate",language:"en",market:"Canada",research_notes:sentinel});
      await insert("cm_pilot_agreements",{id:agreement,pilot_id:id,revision:1,scope_reference:sentinel,access_arrangement_reference:sentinel,payment_arrangement_reference:sentinel,agreed_start_date:"2026-09-23",confirmed_by:sentinel,confirmed_at:now,created_at:now,created_by_operator_id:authority});
      await db.prepare("UPDATE cm_pilots SET status='active',current_question_set_id=?,active_agreement_id=?,question_set_version=1 WHERE id=?").bind(set,agreement,id).run();
      let prior=null;for(let n=0;n<3;n++){
        const observation=opaqueId();await insert("cm_observations",{id:observation,pilot_id:id,question_set_id:set,question_id:question,prompt_text:sentinel,platform:"Synthetic",collection_method:"manual_ui",search_mode:"disabled",language:"en",market:"Canada",observed_at:now,run_status:"success",source_reference:sentinel,response_text:sentinel,mentioned:1,supersedes_id:prior,correction_reason:prior?"Synthetic correction":null,created_at:now,created_by_operator_id:authority});
        await insert("cm_observation_citations",{id:opaqueId(),pilot_id:id,observation_id:observation,position:1,url:"https://example.com/",label:sentinel});prior=observation;
      }
      const change=opaqueId(),revision=opaqueId(),approval=opaqueId(),publication=opaqueId();
      await insert("cm_improvements",{id:change,pilot_id:id,slot:1,created_at:now,updated_at:now,created_by_operator_id:authority});
      await insert("cm_improvement_revisions",{id:revision,pilot_id:id,improvement_id:change,revision:1,page_url:"https://example.com/",rationale:sentinel,proposed_change:sentinel,created_at:now,created_by_operator_id:authority});
      await db.prepare("UPDATE cm_improvements SET current_revision_id=? WHERE id=?").bind(revision,change).run();
      await insert("cm_change_approvals",{id:approval,pilot_id:id,improvement_revision_id:revision,customer_approver:sentinel,approved_at:now,evidence_reference:sentinel,created_at:now,created_by_operator_id:authority});
      await insert("cm_change_publications",{id:publication,pilot_id:id,improvement_revision_id:revision,approval_id:approval,published_at:now,evidence_reference:sentinel,created_at:now,created_by_operator_id:authority});
      await insert("cm_outcomes",{id:opaqueId(),pilot_id:id,period_start:now-DAY,period_end:now,metric:"qualified_leads",value:0,source_reference:sentinel,method:sentinel,definition:sentinel,limitations:sentinel,created_at:now,created_by_operator_id:authority});
      let priorReport=null;const hash=await sha256("{}");let share,session;
      for(let n=0;n<2;n++){const report=opaqueId();await insert("cm_report_snapshots",{id:report,pilot_id:id,kind:"weekly",period_start:now-DAY,period_end:now,projection_schema_version:1,public_projection_json:"{}",private_evidence_manifest_json:JSON.stringify({synthetic:sentinel}),content_digest:hash,corrects_report_id:priorReport,created_at:now,created_by_operator_id:authority});priorReport=report;}
      share=opaqueId();session=opaqueId();await insert("cm_report_shares",{id:share,pilot_id:id,report_id:priorReport,token_hash:opaqueId(32),created_at:now,expires_at:now+7*DAY,reviewed_by_operator_id:authority,reviewed_content_digest:hash});
      await insert("cm_report_sessions",{id:session,pilot_id:id,report_id:priorReport,share_id:share,session_hash:opaqueId(32),created_at:now,expires_at:now+DAY});
      for(const [scope,type,resource] of [[`POST:/api/v1/operator/pilots/${id}/observation:${authority}`,"observation",prior],[`POST:/api/v1/operator/pilots:${authority}`,"pilot",id]])await insert("cm_idempotency_records",{id:opaqueId(),scope,key_digest:opaqueId(32),request_fingerprint:opaqueId(32),state:"completed",lease_generation:1,lease_until:now+1000,resource_type:type,resource_id:resource,response_status:201,response_json:JSON.stringify({synthetic:sentinel}),created_at:now,expires_at:now+DAY});
      await insert("cm_activity_events",{id:opaqueId(),operator_id:authority,action:"synthetic",resource_type:"pilot",resource_id:id,pilot_id:id,occurred_at:now,request_id:opaqueId(),metadata_json:"{}"});
      return {id,share,session};
    }
    const first=await seedPilot(),sibling=await seedPilot();
    const tables=(await db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name LIKE 'cm_%' ORDER BY name").all()).results.map(r=>r.name);
    const backup=[];for(const table of tables)backup.push({table,rows:(await db.prepare(`SELECT * FROM ${table}`).all()).results});
    const counts=async()=>Object.fromEntries(await Promise.all(tables.map(async table=>[table,(await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n])));
    async function complete(ctx,id){for(let n=0;n<200;n++){const result=await stepErasure(ctx,id,3);assert.ok(result.deleted<=3);if(result.state==="completed")return;assert.notEqual(result.state,"awaiting_pilot_erasure");}assert.fail("Erasure failed to finish within bounded test steps");}
    let firstObligation;
    await t.test("dry-run plans are read-only, exact, expiring and not retention overrides",async()=>{
      const before=await counts(),plan=await planErasure(c,"pilot",first.id,"privacy_request");assert.deepEqual(await counts(),before);assert.equal(plan.targets.length,1);assert.ok(!JSON.stringify(plan).includes(sentinel));
      await assert.rejects(()=>planErasure(c,"pilot",first.id,"retention_expiry"),e=>e.code==="RETENTION_NOT_ENDED");
      await assert.rejects(()=>authorizeErasure(c,{...plan,scopeId:sibling.id}),e=>e.code==="ERASURE_CHANGED");
      await assert.rejects(()=>authorizeErasure({...c,now:()=>now+300001},plan),e=>e.code==="ERASURE_CHANGED");
      await assert.rejects(()=>planErasure({...c,ledger:db},"pilot",first.id,"privacy_request"),e=>e.code==="ERASURE_NOT_READY");
    });
    await t.test("scope races roll back authorization and create no ledger obligations",async()=>{
      const plan=await planErasure(c,"inquiry",inquiry,"privacy_request");
      const before=(await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(first.id).first()).version;
      const racing={prepare:s=>db.prepare(s),batch:async statements=>{await db.prepare("UPDATE cm_inquiries SET version=version+1 WHERE id=?").bind(inquiry).run();return db.batch(statements);}};
      await assert.rejects(()=>authorizeErasure({...c,db:racing},plan),e=>e.code==="ERASURE_CHANGED");
      assert.equal((await db.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(first.id).first()).version,before);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_deletion_records").first()).n,0);
      assert.equal((await ledger.prepare("SELECT count(*) AS n FROM cm_deletion_records").first()).n,0);
    });
    await t.test("ledger failure denies access without purging; persisted obligation can resume",async()=>{
      const plan=await planErasure(c,"pilot",first.id,"privacy_request"),unavailable={prepare(){throw new Error("Synthetic ledger outage")}};
      await assert.rejects(()=>authorizeErasure({...c,ledger:unavailable},plan),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");firstObligation=plan.id;
      assert.ok(await db.prepare("SELECT id FROM cm_pilots WHERE id=?").bind(first.id).first());
      await assert.rejects(()=>readPilot({db,now:()=>now},first.id),e=>e.code==="NOT_FOUND");
      assert.equal((await readPilot({db,now:()=>now},sibling.id)).id,sibling.id);
      await assert.rejects(()=>stepErasure({...c,ledger:unavailable},plan.id),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");
      assert.equal((await stepErasure(c,plan.id,1)).phase,"detach_pointers");
      assert.ok(await ledger.prepare("SELECT id FROM cm_deletion_records WHERE id=?").bind(plan.id).first());
    });
    await t.test("interrupted bounded erasure resumes and preserves the shared inquiry and sibling",async()=>{
      const fail={prepare:s=>db.prepare(s),batch:async statements=>{await db.batch(statements);throw new Error("Synthetic lost acknowledgment after commit")}};
      await assert.rejects(()=>stepErasure({...c,db:fail},firstObligation,1),e=>e.code==="ERASURE_UNCERTAIN");
      await complete(c,firstObligation);
      assert.equal(await db.prepare("SELECT id FROM cm_pilots WHERE id=?").bind(first.id).first(),null);
      assert.ok(await db.prepare("SELECT id FROM cm_pilots WHERE id=?").bind(sibling.id).first());
      assert.equal((await requireRetainedInquiry(db,inquiry,now)).id,inquiry);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_idempotency_records").first()).n,2);
      assert.equal((await db.prepare("SELECT count(*) AS n FROM cm_report_sessions").first()).n,1);
      assert.deepEqual((await db.prepare("PRAGMA foreign_key_check").all()).results,[]);
      assert.deepEqual(await stepErasure(c,firstObligation),{state:"completed",deleted:0});
    });
    await t.test("explicit inquiry scope requires child completion before contact removal",async()=>{
      const plan=await planErasure(c,"inquiry",inquiry,"privacy_request"),approved=await authorizeErasure(c,plan);
      assert.equal(approved.obligationIds.length,2);
      assert.equal((await stepErasure(c,plan.id)).state,"awaiting_pilot_erasure");
      await assert.rejects(()=>requireRetainedInquiry(db,inquiry,now),e=>e.code==="NOT_FOUND");
      for(const id of approved.obligationIds)await complete(c,id);
      assert.equal(await db.prepare("SELECT id FROM cm_inquiries WHERE id=?").bind(inquiry).first(),null);
      for(const table of tables.filter(t=>!["cm_operators","cm_consent_versions","cm_deletion_records"].includes(t)))assert.equal((await db.prepare(`SELECT count(*) AS n FROM ${table}`).first()).n,0,table);
      assert.ok(!JSON.stringify((await ledger.prepare("SELECT * FROM cm_deletion_records").all()).results).includes(sentinel));
    });
    await t.test("logical backup restore replays the independent ledger and removes resurrected records",async()=>{
      const statements=[restored.prepare("PRAGMA defer_foreign_keys=ON")];
      for(const {table,rows} of backup)for(const row of rows){const keys=Object.keys(row);statements.push(restored.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(()=>"?").join(",")})`).bind(...Object.values(row)));}
      await restored.batch(statements);assert.deepEqual((await restored.prepare("PRAGMA foreign_key_check").all()).results,[]);
      const rc={...c,db:restored};let cursor=null,ids=[];
      do{const page=await replayErasureLedgerPage(rc,cursor,1);ids.push(...page.obligationIds);cursor=page.nextCursor;}while(cursor);
      assert.equal(ids.length,3);
      await assert.rejects(()=>readPilot({db:restored,now:()=>now},first.id),e=>e.code==="NOT_FOUND");
      await assert.rejects(()=>readPilot({db:restored,now:()=>now},sibling.id),e=>e.code==="NOT_FOUND");
      for(let n=0;n<20;n++){const result=await invalidateRestoredAuthority(rc,1);if(result.state==="authority_invalidated")break;if(n===19)assert.fail("Authority invalidation did not finish");}
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_report_sessions").first()).n,0);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_report_shares WHERE revoked_at IS NULL").first()).n,0);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_operators WHERE active=1").first()).n,0);
      // This older child was absent when the whole-inquiry request was approved.
      const historical=opaqueId();
      await restored.prepare("INSERT INTO cm_pilots (id,inquiry_id,customer_name,website_origin,scope_summary,status,version,created_at,updated_at,created_by_operator_id) VALUES (?,?,?,?,?,'draft',1,?,?,?)").bind(historical,inquiry,sentinel,"https://example.com/",sentinel,now,now,authority).run();
      await assert.rejects(()=>reconcileRestoredInquiryChildren(rc,firstObligation),e=>e.code==="RECOVERY_LEDGER_CONFLICT");
      const parent=(await restored.prepare("SELECT id FROM cm_deletion_records WHERE scope_type='inquiry'").first()).id;
      const unavailable={prepare(){throw new Error("Synthetic outage")}};
      await assert.rejects(()=>reconcileRestoredInquiryChildren({...rc,ledger:unavailable},parent),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");
      assert.equal((await restored.prepare("SELECT version FROM cm_pilots WHERE id=?").bind(historical).first()).version,1);
      let runner=createRecoveryRun(rc,3),restarted=false,result;
      for(let n=0;n<400;n++){
        result=await runner.step();assert.equal(result.trafficReleaseAllowed,false);
        if(result.phase==="restore_children"){
          assert.equal(result.processed,1);
          const derived=await ledger.prepare("SELECT * FROM cm_deletion_records WHERE scope_type='pilot' AND scope_id=?").bind(historical).first();
          const original=await ledger.prepare("SELECT * FROM cm_deletion_records WHERE id=?").bind(parent).first();
          for(const key of ["reason_code","requested_at","authorized_by"])assert.equal(derived[key],original[key]);
          assert.ok(await restored.prepare("SELECT id FROM cm_pilots WHERE id=?").bind(historical).first(),"derivation alone must not purge source");
          runner=createRecoveryRun(rc,3);restarted=true;
        }
        if(result.state!=="in_progress")break;
      }
      assert.ok(restarted);assert.equal(result.state,"local_checks_passed");assert.deepEqual(result.review,[]);assert.equal(result.remainingGates.length,4);
      assert.equal(await restored.prepare("SELECT id FROM cm_pilots WHERE id=?").bind(historical).first(),null);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_inquiries").first()).n,0);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_report_shares").first()).n,0);
      assert.deepEqual((await restored.prepare("PRAGMA foreign_key_check").all()).results,[]);
      assert.equal((await ledger.prepare("SELECT count(*) AS n FROM cm_deletion_records").first()).n,4);
    });
    await t.test("coordinator detects a ledger insertion behind its cursor and reconciles a fresh pass",async()=>{
      const rc={...c,db:restored},runner=createRecoveryRun(rc,1);
      assert.equal((await runner.step()).phase,"import_ledger");
      const lateId="00000000000000000000000000000000",lateScope=opaqueId();
      await ledger.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'pilot',?,'privacy_request',?,?,'authorized',?)").bind(lateId,lateScope,now,authority,now+31*DAY).run();
      let detected=false,result;
      for(let n=0;n<100;n++){
        try{result=await runner.step();assert.equal(result.trafficReleaseAllowed,false);assert.equal(result.state,"in_progress");}
        catch(error){assert.equal(error.code,"RECOVERY_LEDGER_CHANGED");detected=true;break;}
      }
      assert.ok(detected);
      for(let n=0;n<100;n++){result=await runner.step();assert.equal(result.trafficReleaseAllowed,false);if(result.state!=="in_progress")break;}
      assert.equal(result.state,"local_checks_passed");
      assert.equal((await restored.prepare("SELECT state FROM cm_deletion_records WHERE id=?").bind(lateId).first()).state,"completed");
      // A prior successful check cannot be reused after authority changes.
      await restored.prepare("UPDATE cm_operators SET active=1 WHERE id=?").bind(authority).run();
      for(let n=0;n<20;n++){
        try{result=await runner.step();assert.equal(result.state,"in_progress");}
        catch(error){assert.equal(error.code,"RECOVERY_NOT_RECONCILED");return;}
      }
      assert.fail("A previous check was incorrectly reused after restored authority changed");
    });
    await t.test("coordinator rejects unsupported scopes, unavailable ledgers and non-isolated contexts",async()=>{
      const rc={...c,db:restored};
      assert.throws(()=>createRecoveryRun({...rc,trafficDisabled:false}),e=>e.code==="RECOVERY_NOT_READY");
      assert.throws(()=>createRecoveryRun({...rc,ledger:restored}),e=>e.code==="RECOVERY_NOT_READY");
      assert.throws(()=>createRecoveryRun(rc,101),e=>e.code==="INVALID_BATCH");
      let offline=false;
      const switching={prepare(sql){if(offline)throw new Error("Synthetic outage");return ledger.prepare(sql);}};
      const runner=createRecoveryRun({...rc,ledger:switching},100);
      await runner.step();offline=true;
      await assert.rejects(()=>runner.step(),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");
      assert.equal((await restored.prepare("SELECT active FROM cm_operators WHERE id=?").bind(authority).first()).active,1);
      const unsupported=opaqueId();
      await ledger.prepare("INSERT INTO cm_deletion_records (id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,recovery_until) VALUES (?,'report',?,'privacy_request',?,?,'authorized',?)").bind(unsupported,opaqueId(),now,authority,now+31*DAY).run();
      await assert.rejects(()=>createRecoveryRun(rc,100).step(),e=>e.code==="UNSUPPORTED_RECOVERY_SCOPE");
      await ledger.prepare("DELETE FROM cm_deletion_records WHERE id=?").bind(unsupported).run();
    });
    await t.test("restored expired raw evidence is purged while retained reports survive; core expiry needs review",async()=>{
      // Restore an unrelated synthetic customer by remapping the captured fixture.
      // Keep the current consent/operator identities and the independent ledger.
      const mapping=new Map();
      for(const {rows} of backup)for(const row of rows)for(const value of Object.values(row)){
        if(typeof value==="string"&&/^[a-f0-9]{32}$/.test(value)&&![authority,consent].includes(value)&&!mapping.has(value))mapping.set(value,opaqueId());
      }
      const restoredRows=[restored.prepare("PRAGMA defer_foreign_keys=ON")];
      for(const {table,rows} of backup){
        if(["cm_operators","cm_consent_versions","cm_deletion_records"].includes(table))continue;
        for(const original of rows){
          const row={...original};
          for(const [key,value] of Object.entries(row)){
            if(mapping.has(value))row[key]=mapping.get(value);
            else if(key==="scope")for(const [oldId,newId] of mapping)row[key]=row[key].replaceAll(oldId,newId);
          }
          if(table==="cm_pilots"){row.status="cancelled";row.closed_at=now;}
          const keys=Object.keys(row);restoredRows.push(restored.prepare(`INSERT INTO ${table} (${keys.join(",")}) VALUES (${keys.map(()=>"?").join(",")})`).bind(...Object.values(row)));
        }
      }
      await restored.batch(restoredRows);now+=91*DAY;
      const rc={...c,db:restored},runner=createRecoveryRun(rc,3);let result;
      for(let n=0;n<200;n++){result=await runner.step();assert.equal(result.trafficReleaseAllowed,false);if(result.state!=="in_progress")break;}
      assert.equal(result.state,"local_checks_passed");
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_observations WHERE response_text IS NOT NULL OR response_purged_at IS NULL").first()).n,0);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_observations WHERE response_purged_at=?").bind(now).first()).n,6);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_observation_citations").first()).n,0);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_report_snapshots").first()).n,4);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_pilots").first()).n,2);
      // A later deadline is a new observation, not authority to erase core data.
      now+=275*DAY;
      for(let n=0;n<20;n++){result=await runner.step();if(result.state!=="in_progress")break;}
      assert.equal(result.state,"review_required");assert.equal(result.trafficReleaseAllowed,false);
      assert.deepEqual(result.review,["pilot_core","inquiry_core"]);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_report_snapshots").first()).n,4);
      assert.equal((await restored.prepare("SELECT count(*) AS n FROM cm_inquiries").first()).n,1);
      assert.deepEqual((await restored.prepare("PRAGMA foreign_key_check").all()).results,[]);
    });
    await t.test("recovery fails closed on ledger outage or conflicting local obligations",async()=>{
      const unavailable={prepare(){throw new Error("Synthetic outage")}};
      await assert.rejects(()=>replayErasureLedgerPage({...c,db:restored,ledger:unavailable}),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");
      await assert.rejects(()=>invalidateRestoredAuthority({...c,db:restored,ledger:unavailable}),e=>e.code==="ERASURE_LEDGER_UNAVAILABLE");
      const firstId=(await ledger.prepare("SELECT id FROM cm_deletion_records ORDER BY id LIMIT 1").first()).id;
      await restored.prepare("UPDATE cm_deletion_records SET state='requested',authorized_by=NULL,completed_at=NULL WHERE id=?").bind(firstId).run();
      await assert.rejects(()=>replayErasureLedgerPage({...c,db:restored}),e=>e.code==="RECOVERY_LEDGER_CONFLICT");
      await assert.rejects(()=>stepErasure({...c,environment:"production"},firstObligation),e=>e.code==="ERASURE_NOT_READY");
      await assert.rejects(()=>stepErasure(c,firstObligation,101),e=>e.code==="INVALID_BATCH");
    });
  }finally{await runtime.dispose();await rm(directory,{recursive:true,force:true});}
});
