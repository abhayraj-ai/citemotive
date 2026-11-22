import { ApiError,opaqueId,sha256 } from "./http.ts";
import type { Database } from "./operator-auth.ts";
import { DAY,pilotDeadlineSql,inquiryDeadlineSql } from "./retention-policy.ts";

// Internal, isolated rehearsal only. No HTTP adapter or production authority.
// The ledger must be provisioned separately, never restored with the app DB.
export type ErasureContext={db:Database;ledger:Database;environment:"isolated-synthetic";trafficDisabled:true;authority:string;now:()=>number};
type Scope="pilot"|"inquiry";
type Target={scope:Scope;id:string;version:number};
export type ErasurePlan={id:string;scope:Scope;scopeId:string;reason:"privacy_request"|"retention_expiry";generatedAt:number;targets:Target[];digest:string};
type Obligation={id:string;scope_type:Scope;scope_id:string;reason_code:string;requested_at:number;authorized_by:string;state:string;completed_at:number|null;recovery_until:number};
const idPattern=/^[a-f0-9]{32}$/;
function ready(c:ErasureContext){
  if(c.environment!=="isolated-synthetic"||c.trafficDisabled!==true||c.ledger===c.db||!idPattern.test(c.authority)||!Number.isSafeInteger(c.now())||c.now()<0)
    throw new ApiError(503,"ERASURE_NOT_READY","Erasure requires isolated data, separate ledger and explicit maintenance authority.");
}
function checkId(id:string){if(!idPattern.test(id))throw new ApiError(400,"INVALID_SCOPE","Use one exact opaque resource ID.");}
async function targets(c:ErasureContext,scope:Scope,id:string):Promise<Target[]>{
  if(scope!=="pilot"&&scope!=="inquiry")throw new ApiError(400,"INVALID_SCOPE","Only pilot or inquiry erasure is supported.");
  checkId(id);const table=scope==="pilot"?"cm_pilots":"cm_inquiries";
  const parent=await c.db.prepare(`SELECT id,version FROM ${table} WHERE id=?`).bind(id).first<{id:string;version:number}>();
  if(!parent)throw new ApiError(404,"NOT_FOUND","Erasure target unavailable.");
  const children=scope==="inquiry"?(await c.db.prepare("SELECT id,version FROM cm_pilots WHERE inquiry_id=? ORDER BY id LIMIT 100").bind(id).all<{id:string;version:number}>()).results:[];
  if(children.length>=100)throw new ApiError(409,"ERASURE_SCOPE_TOO_LARGE","Review pilot scopes separately before this inquiry.");
  return [...children.map(p=>({scope:"pilot" as const,...p})),{scope,...parent}];
}
export async function planErasure(c:ErasureContext,scope:Scope,scopeId:string,reason:ErasurePlan["reason"]):Promise<ErasurePlan>{
  ready(c);if(!["privacy_request","retention_expiry"].includes(reason))throw new ApiError(400,"INVALID_REASON","Use a documented erasure reason.");
  await checkDeadline(c,scope,scopeId,reason);
  const plan={id:opaqueId(),scope,scopeId,reason,generatedAt:c.now(),targets:await targets(c,scope,scopeId)};
  return {...plan,digest:await sha256(JSON.stringify(plan))};
}
async function checkDeadline(c:ErasureContext,scope:Scope,id:string,reason:ErasurePlan["reason"]){
  if(reason!=="retention_expiry")return;
  const row=scope==="pilot"?await c.db.prepare(`SELECT ${pilotDeadlineSql} AS deadline FROM cm_pilots p WHERE p.id=?`).bind(id).first<{deadline:number}>():await c.db.prepare(`SELECT ${inquiryDeadlineSql} AS deadline FROM cm_inquiries i WHERE i.id=?`).bind(id).first<{deadline:number}>();
  if(!row||row.deadline>c.now())throw new ApiError(409,"RETENTION_NOT_ENDED","Retention expiry does not authorize this scope yet.");
}
function obligationId(plan:ErasurePlan,index:number){return index===plan.targets.length-1?plan.id:null;}
function assertStatement(db:Database,now:number,ids:string[],expression="changes()=1"){
  const id=opaqueId();ids.push(id);
  return db.prepare(`INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'mutation_assertion','erasure',?,?,?,json_object('guardPassed',CASE WHEN ${expression} THEN 1 ELSE 0 END))`).bind(id,opaqueId(),now,opaqueId());
}
function removeAssertions(db:Database,ids:string[]){return db.prepare(`DELETE FROM cm_activity_events WHERE id IN (${ids.map(()=>"?").join(",")})`).bind(...ids);}
async function batch(c:ErasureContext,statements:D1PreparedStatement[]){
  try{await c.db.batch(statements);}catch(error){
    if(error instanceof Error&&error.message.includes("cm_mutation_guard"))throw new ApiError(409,"ERASURE_CHANGED","The reviewed scope changed; no part of this batch was committed.");
    throw new ApiError(503,"ERASURE_UNCERTAIN","Erasure progress is uncertain. Inspect persisted obligations before resuming.");
  }
}
const columns="id,scope_type,scope_id,reason_code,requested_at,authorized_by,state,completed_at,recovery_until";
async function readObligation(db:Database,id:string){return db.prepare(`SELECT ${columns} FROM cm_deletion_records WHERE id=? AND authorized_by IS NOT NULL AND state IN ('authorized','in_progress','completed','failed')`).bind(id).first<Obligation>();}
function identity(o:Obligation){return JSON.stringify([o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by]);}
async function persistLedger(c:ErasureContext,o:Obligation){
  try{
    await c.ledger.prepare(`INSERT INTO cm_deletion_records (${columns}) VALUES (?,?,?,?,?,?,'authorized',NULL,?) ON CONFLICT(id) DO NOTHING`)
      .bind(o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by,Math.max(o.recovery_until,c.now()+31*DAY)).run();
    const saved=await readObligation(c.ledger,o.id);
    if(!saved||identity(saved)!==identity(o))throw new Error("Ledger mismatch");
    await c.ledger.prepare("UPDATE cm_deletion_records SET recovery_until=max(recovery_until,?) WHERE id=?").bind(Math.max(o.recovery_until,c.now()+31*DAY),o.id).run();
  }catch{throw new ApiError(503,"ERASURE_LEDGER_UNAVAILABLE","Access remains denied. No source deletion may proceed without the independent obligation.");}
}
export async function authorizeErasure(c:ErasureContext,plan:ErasurePlan){
  ready(c);checkId(plan.id);
  if(!["privacy_request","retention_expiry"].includes(plan.reason))throw new ApiError(400,"INVALID_REASON","Use a documented erasure reason.");
  await checkDeadline(c,plan.scope,plan.scopeId,plan.reason);
  const {digest,...unsigned}=plan;
  if(c.now()<plan.generatedAt||c.now()-plan.generatedAt>300000||await sha256(JSON.stringify(unsigned))!==digest||JSON.stringify(await targets(c,plan.scope,plan.scopeId))!==JSON.stringify(plan.targets))
    throw new ApiError(409,"ERASURE_CHANGED","Review a fresh exact-scope erasure plan.");
  const now=c.now(),assertIds:string[]=[],statements:D1PreparedStatement[]=[],obligations:Obligation[]=[];
  for(const [index,target] of plan.targets.entries()){
    const table=target.scope==="pilot"?"cm_pilots":"cm_inquiries";
    statements.push(c.db.prepare(`UPDATE ${table} SET version=version+1 WHERE id=? AND version=?`).bind(target.id,target.version),assertStatement(c.db,now,assertIds));
    const o:Obligation={id:obligationId(plan,index)??opaqueId(),scope_type:target.scope,scope_id:target.id,reason_code:plan.reason,requested_at:now,authorized_by:c.authority,state:"authorized",completed_at:null,recovery_until:now+31*DAY};obligations.push(o);
    statements.push(c.db.prepare(`INSERT INTO cm_deletion_records (${columns}) VALUES (?,?,?,?,?,?,'authorized',NULL,?)`).bind(o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by,o.recovery_until));
  }
  // Inquiry version fencing catches a child pilot inserted since plan review.
  statements.push(removeAssertions(c.db,assertIds));await batch(c,statements);
  // Local denial is durable before the independent write. A failed ledger write
  // never permits purge; resume by the persisted local obligation IDs.
  for(const o of obligations)await persistLedger(c,o);
  return {obligationIds:obligations.map(o=>o.id),scope:plan.scope,scopeId:plan.scopeId};
}

// Restore preparation, not permission to resume traffic. The caller must read
// every page before replaying physical erasure and finishing recovery checks.
export async function replayErasureLedgerPage(c:ErasureContext,afterId:string|null=null,limit=100){
  const page=await readRecoveryLedgerPage(c,afterId,limit);
  const selected=page.obligations;
  for(const o of selected){
    const existing=await c.db.prepare(`SELECT ${columns} FROM cm_deletion_records WHERE id=?`).bind(o.id).first<Obligation>();
    if(existing&&identity(existing)!==identity(o))throw new ApiError(503,"RECOVERY_LEDGER_CONFLICT","Do not serve data with inconsistent erasure obligations.");
    await c.db.prepare(`INSERT INTO cm_deletion_records (${columns}) VALUES (?,?,?,?,?,?,'authorized',NULL,?) ON CONFLICT(id) DO UPDATE SET state='authorized',completed_at=NULL,recovery_until=max(recovery_until,excluded.recovery_until)`)
      .bind(o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by,o.recovery_until).run();
  }
  return {obligationIds:selected.map(o=>o.id),nextCursor:page.nextCursor,identityDigest:page.identityDigest};
}

// A bounded read also used by the coordinator's second, independent full pass.
// Recovery dates/state may advance; immutable obligation identities must agree.
export async function readRecoveryLedgerPage(c:ErasureContext,afterId:string|null=null,limit=100){
  ready(c);if(afterId!==null)checkId(afterId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 obligations per page.");
  let rows:Obligation[];
  try{rows=(await c.ledger.prepare(`SELECT ${columns} FROM cm_deletion_records WHERE authorized_by IS NOT NULL AND state IN ('authorized','in_progress','completed','failed') AND (? IS NULL OR id>?) ORDER BY id LIMIT ?`).bind(afterId,afterId,limit+1).all<Obligation>()).results;}
  catch{throw new ApiError(503,"ERASURE_LEDGER_UNAVAILABLE","Recovery must remain isolated until all independent obligations can be read.");}
  const selected=rows.slice(0,limit);
  for(const o of selected){
    if(!["pilot","inquiry"].includes(o.scope_type))throw new ApiError(503,"UNSUPPORTED_RECOVERY_SCOPE","Recovery needs a handler for every ledger scope.");
  }
  return {obligations:selected,nextCursor:rows.length>limit?selected.at(-1)!.id:null,identityDigest:await sha256(JSON.stringify(selected.map(identity)))};
}

// A trusted whole-inquiry obligation also covers children resurrected from an
// older backup, even if those children were absent from its original plan.
// No pilot-only obligation may authorize removal of a sibling or parent.
export async function reconcileRestoredInquiryChildren(c:ErasureContext,parentId:string,limit=25){
  ready(c);checkId(parentId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 restored children per step.");
  const parent=await readObligation(c.db,parentId);let trusted:Obligation|null;
  try{trusted=await readObligation(c.ledger,parentId);}catch{throw new ApiError(503,"ERASURE_LEDGER_UNAVAILABLE","Restored child scope requires its independent parent obligation.");}
  if(!parent||!trusted||parent.scope_type!=="inquiry"||identity(parent)!==identity(trusted))throw new ApiError(503,"RECOVERY_LEDGER_CONFLICT","A matching independent whole-inquiry obligation is required.");
  const children=(await c.db.prepare(`SELECT p.id,p.version FROM cm_pilots p WHERE p.inquiry_id=? AND NOT EXISTS
    (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='pilot' AND d.scope_id=p.id AND d.authorized_by IS NOT NULL AND d.state IN ('authorized','in_progress','failed')) ORDER BY p.id LIMIT ?`).bind(parent.scope_id,limit).all<{id:string;version:number}>()).results;
  const obligationIds:string[]=[];
  for(const child of children){
    const id=(await sha256(JSON.stringify(["restored-inquiry-child-v1",parent.id,child.id]))).slice(0,32),now=c.now();
    const o:Obligation={...parent,id,scope_type:"pilot",scope_id:child.id,state:"authorized",completed_at:null,recovery_until:Math.max(parent.recovery_until,now+31*DAY)};
    const existing=await c.db.prepare(`SELECT ${columns} FROM cm_deletion_records WHERE id=?`).bind(id).first<Obligation>();
    if(existing&&identity(existing)!==identity(o))throw new ApiError(503,"RECOVERY_LEDGER_CONFLICT","Restored child obligation identity conflicts; no scope may be guessed.");
    const assertions:string[]=[];
    await batch(c,[
      c.db.prepare("UPDATE cm_deletion_records SET state='in_progress',completed_at=NULL WHERE id=? AND scope_type='inquiry' AND scope_id=? AND reason_code=? AND requested_at=? AND authorized_by=? AND state IN ('authorized','in_progress','completed','failed')").bind(parent.id,parent.scope_id,parent.reason_code,parent.requested_at,parent.authorized_by),assertStatement(c.db,now,assertions),
      c.db.prepare("UPDATE cm_pilots SET version=version+1 WHERE id=? AND inquiry_id=? AND version=?").bind(child.id,parent.scope_id,child.version),assertStatement(c.db,now,assertions),
      c.db.prepare(`INSERT INTO cm_deletion_records (${columns}) VALUES (?,?,?,?,?,?,'authorized',NULL,?) ON CONFLICT(id) DO UPDATE SET state='authorized',completed_at=NULL,recovery_until=max(recovery_until,excluded.recovery_until)
        WHERE scope_type=excluded.scope_type AND scope_id=excluded.scope_id AND reason_code=excluded.reason_code AND requested_at=excluded.requested_at AND authorized_by=excluded.authorized_by`)
        .bind(o.id,o.scope_type,o.scope_id,o.reason_code,o.requested_at,o.authorized_by,o.recovery_until),assertStatement(c.db,now,assertions),removeAssertions(c.db,assertions),
    ]);
    // Denial first, independent write second, physical purge only in stepErasure.
    await persistLedger(c,o);obligationIds.push(id);
  }
  return {processed:obligationIds.length,obligationIds};
}

// One bounded preparation batch. Never enables traffic or re-enables operators.
export async function invalidateRestoredAuthority(c:ErasureContext,limit=100){
  ready(c);if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 restored records per step.");
  if(!await c.db.prepare("SELECT id FROM cm_operators WHERE id=?").bind(c.authority).first())throw new ApiError(503,"RECOVERY_AUTHORITY_REQUIRED","Provision the explicitly approved recovery actor before attributing revocations.");
  // Verify ledger availability before any recovery preparation. All pages must
  // still be imported and replayed separately; this is not a recovery certificate.
  try{await c.ledger.prepare("SELECT id FROM cm_deletion_records LIMIT 1").all();}catch{throw new ApiError(503,"ERASURE_LEDGER_UNAVAILABLE","Recovery must remain isolated.");}
  const now=c.now();
  for(const phase of ["sessions","shares","operators","leases"] as const){
    const table={sessions:"cm_report_sessions",shares:"cm_report_shares",operators:"cm_operators",leases:"cm_idempotency_records"}[phase];
    const where={sessions:"1=1",shares:"revoked_at IS NULL",operators:"active=1",leases:"state='reserved'"}[phase];
    const rows=(await c.db.prepare(`SELECT id FROM ${table} WHERE ${where} ORDER BY id LIMIT ?`).bind(limit).all<{id:string}>()).results;
    if(!rows.length)continue;
    const placeholders=rows.map(()=>"?").join(","),ids=rows.map(r=>r.id);
    const statement=phase==="sessions"?c.db.prepare(`DELETE FROM cm_report_sessions WHERE id IN (${placeholders})`).bind(...ids):phase==="shares"?c.db.prepare(`UPDATE cm_report_shares SET revoked_at=max(created_at,?),revoked_by_operator_id=? WHERE id IN (${placeholders}) AND revoked_at IS NULL`).bind(now,c.authority,...ids):phase==="operators"?c.db.prepare(`UPDATE cm_operators SET active=0,version=version+1,updated_at=? WHERE id IN (${placeholders}) AND active=1`).bind(now,...ids):c.db.prepare(`UPDATE cm_idempotency_records SET state='retryable',lease_generation=lease_generation+1,lease_until=? WHERE id IN (${placeholders}) AND state='reserved'`).bind(now,...ids);
    const assertions:string[]=[];await batch(c,[statement,assertStatement(c.db,now,assertions,`changes()=${ids.length}`),removeAssertions(c.db,assertions)]);
    return {state:"in_progress",phase,processed:ids.length};
  }
  const violations=(await c.db.prepare("PRAGMA foreign_key_check").all()).results;
  if(violations.length)throw new ApiError(503,"RECOVERY_INTEGRITY_FAILED","Recovery remains isolated because foreign-key checks failed.");
  return {state:"authority_invalidated",processed:0};
}

// Leaf-first deletion keeps FK protection active, including correction chains.
// Every statement removes <= limit rows and is scoped again at mutation time.
type Phase={table:string;where:string;bind:(id:string)=>string[]};
const simple=(table:string,column="pilot_id"):Phase=>({table,where:`a.${column}=?`,bind:id=>[id]});
const leaf=(table:string,link="supersedes_id",column="pilot_id"):Phase=>({table,where:`a.${column}=? AND NOT EXISTS (SELECT 1 FROM ${table} n WHERE n.${link}=a.id)`,bind:id=>[id]});
const pilotPhases:Phase[]=[
  {table:"cm_idempotency_records",where:"(substr(a.scope,1,length(?))=? OR (a.resource_type='pilot' AND a.resource_id=?))",bind:id=>[`POST:/api/v1/operator/pilots/${id}/`,`POST:/api/v1/operator/pilots/${id}/`,id]},
  simple("cm_report_sessions"),simple("cm_report_shares"),leaf("cm_report_snapshots","corrects_report_id"),
  leaf("cm_change_publications"),leaf("cm_change_approvals"),simple("cm_improvement_revisions"),simple("cm_improvements"),
  simple("cm_observation_citations"),leaf("cm_observations"),leaf("cm_outcomes"),simple("cm_question_items"),
  simple("cm_question_set_revisions"),simple("cm_pilot_agreements"),simple("cm_activity_events"),simple("cm_pilots","id"),
];
const inquiryPhases:Phase[]=[
  {table:"cm_idempotency_records",where:"a.resource_type='inquiry' AND a.resource_id=?",bind:id=>[id]},
  leaf("cm_inquiry_notes","supersedes_note_id","inquiry_id"),
  {table:"cm_activity_events",where:"a.resource_type='inquiry' AND a.resource_id=? AND a.pilot_id IS NULL",bind:id=>[id]},
  simple("cm_inquiries","id"),
];
export async function stepErasure(c:ErasureContext,obligationId:string,limit=25){
  ready(c);checkId(obligationId);if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 rows per step.");
  const o=await readObligation(c.db,obligationId);if(!o||!["pilot","inquiry"].includes(o.scope_type))throw new ApiError(404,"NOT_FOUND","Erasure obligation unavailable.");
  await persistLedger(c,o);if(o.state==="completed")return {state:"completed",deleted:0};
  const now=c.now(),ids:string[]=[],fence=[c.db.prepare("UPDATE cm_deletion_records SET state='in_progress' WHERE id=? AND authorized_by=? AND state IN ('authorized','in_progress','failed')").bind(o.id,o.authorized_by),assertStatement(c.db,now,ids)];
  if(o.scope_type==="inquiry"&&await c.db.prepare("SELECT id FROM cm_pilots WHERE inquiry_id=? LIMIT 1").bind(o.scope_id).first())return {state:"awaiting_pilot_erasure",deleted:0};
  if(o.scope_type==="pilot"){
    // Break only the reviewed pilot's cyclic pointers while access is denied.
    // Preserve existing terminal times; active pilots become cancelled for purge.
    const p=await c.db.prepare("SELECT id FROM cm_pilots WHERE id=? AND (active_agreement_id IS NOT NULL OR current_question_set_id IS NOT NULL OR status='active')").bind(o.scope_id).first();
    const improvement=await c.db.prepare("SELECT id FROM cm_improvements WHERE pilot_id=? AND current_revision_id IS NOT NULL LIMIT 1").bind(o.scope_id).first();
    if(p||improvement){
      if(p)fence.push(c.db.prepare("UPDATE cm_pilots SET active_agreement_id=NULL,current_question_set_id=NULL,status=CASE WHEN status='active' THEN 'cancelled' ELSE status END,closed_at=CASE WHEN status='active' THEN ? ELSE closed_at END,version=version+1 WHERE id=?").bind(now,o.scope_id));
      if(improvement)fence.push(c.db.prepare("UPDATE cm_improvements SET current_revision_id=NULL,version=version+1 WHERE id=? AND pilot_id=?").bind(improvement.id,o.scope_id));
      fence.push(removeAssertions(c.db,ids));await batch(c,fence);return {state:"in_progress",phase:"detach_pointers",deleted:0};
    }
  }
  for(const phase of o.scope_type==="pilot"?pilotPhases:inquiryPhases){
    const candidates=(await c.db.prepare(`SELECT a.rowid AS row_id FROM ${phase.table} a WHERE ${phase.where} ORDER BY a.rowid LIMIT ?`).bind(...phase.bind(o.scope_id),limit).all<{row_id:number}>()).results;
    if(!candidates.length)continue;
    const selected=candidates.map(r=>r.row_id);
    fence.push(c.db.prepare(`DELETE FROM ${phase.table} AS a WHERE a.rowid IN (${selected.map(()=>"?").join(",")}) AND ${phase.where}`).bind(...selected,...phase.bind(o.scope_id)),assertStatement(c.db,now,ids,`changes()=${selected.length}`),removeAssertions(c.db,ids));
    await batch(c,fence);return {state:"in_progress",phase:phase.table,deleted:selected.length};
  }
  fence.push(c.db.prepare("UPDATE cm_deletion_records SET state='completed',completed_at=?,recovery_until=max(recovery_until,?) WHERE id=? AND state='in_progress'").bind(now,now+31*DAY,o.id),assertStatement(c.db,now,ids),removeAssertions(c.db,ids));
  await batch(c,fence);return {state:"completed",deleted:0};
}
