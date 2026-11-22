import type { Database } from "./operator-auth.ts";
import { ApiError,opaqueId,sha256 } from "./http.ts";
import { calendarYearEnd,DAY,pilotDeadlineSql,inquiryDeadlineSql,closedPilotDeadlineSql } from "./retention-policy.ts";

// There is deliberately no production adapter, public endpoint or scheduler.
// A live maintenance identity, independent ledger and recovery control need verification.
export type MaintenanceContext={db:Database;environment:"isolated-synthetic";trafficDisabled:true;now:()=>number};
export type MaintenanceKind="raw_evidence"|"sessions"|"idempotency"|"rate_buckets"|"audits"|"unlinked_activity"|"consent"|"pilot_core"|"inquiry_core"|"stalled_pilots";
type Item=Record<string,string|number|null>;
export type MaintenancePlan={kind:MaintenanceKind;generatedAt:number;limit:number;items:Item[];digest:string};
function ready(context:MaintenanceContext){
  if(context.environment!=="isolated-synthetic"||context.trafficDisabled!==true)throw new ApiError(503,"MAINTENANCE_NOT_READY","Only isolated synthetic maintenance is enabled.");
  if(!Number.isSafeInteger(context.now())||context.now()<0)throw new ApiError(400,"INVALID_CLOCK","Maintenance requires a valid server clock.");
}
function limitValue(limit:number){if(!Number.isInteger(limit)||limit<1||limit>100)throw new ApiError(400,"INVALID_BATCH","Use 1–100 candidates per maintenance plan.");}
const sessionExpired=`(a.expires_at<=? OR a.revoked_at IS NOT NULL OR EXISTS (SELECT 1 FROM cm_report_shares s JOIN cm_pilots p ON p.id=s.pilot_id WHERE s.id=a.share_id AND (s.revoked_at IS NOT NULL OR s.expires_at<=? OR (p.closed_at IS NOT NULL AND ${closedPilotDeadlineSql}<=?))))`;
export async function planMaintenance(context:MaintenanceContext,kind:MaintenanceKind,limit=25):Promise<MaintenancePlan>{
  ready(context);limitValue(limit);const now=context.now(),db=context.db;
  let items:Item[];
  switch(kind){
    case "raw_evidence":items=(await db.prepare(`SELECT o.id,o.pilot_id,p.closed_at FROM cm_observations o JOIN cm_pilots p ON p.id=o.pilot_id WHERE p.closed_at IS NOT NULL AND p.closed_at+7776000000<=? AND o.response_purged_at IS NULL ORDER BY p.closed_at,o.id LIMIT ?`).bind(now,limit).all<Item>()).results;break;
    case "sessions":items=(await db.prepare(`SELECT a.id FROM cm_report_sessions a WHERE ${sessionExpired} ORDER BY a.expires_at,a.id LIMIT ?`).bind(now,now,now,limit).all<Item>()).results;break;
    case "idempotency":items=(await db.prepare("SELECT id FROM cm_idempotency_records WHERE expires_at<=? AND (state!='reserved' OR lease_until<=?) ORDER BY expires_at,id LIMIT ?").bind(now,now,limit).all<Item>()).results;break;
    case "rate_buckets":items=(await db.prepare("SELECT rule,subject_digest,window_start FROM cm_rate_limit_buckets WHERE expires_at<=? ORDER BY expires_at,rule,subject_digest,window_start LIMIT ?").bind(now,limit).all<Item>()).results;break;
    case "audits":items=(await db.prepare("SELECT id FROM cm_public_audits WHERE expires_at<=? ORDER BY expires_at,id LIMIT ?").bind(now,limit).all<Item>()).results;break;
    case "unlinked_activity":items=(await db.prepare("SELECT id FROM cm_activity_events WHERE pilot_id IS NULL AND resource_type!='inquiry' AND occurred_at<=? ORDER BY occurred_at,id LIMIT ?").bind(now-90*DAY,limit).all<Item>()).results;break;
    case "consent":items=(await db.prepare(`SELECT id,retired_at FROM cm_consent_versions c WHERE retired_at IS NOT NULL AND retired_at<=? AND NOT EXISTS (SELECT 1 FROM cm_inquiries i WHERE i.consent_version_id=c.id) ORDER BY retired_at,id LIMIT ?`).bind(now-365*DAY,limit).all<Item>()).results.filter(row=>calendarYearEnd(Number(row.retired_at))<=now);break;
    case "pilot_core":items=(await db.prepare(`SELECT p.id,p.inquiry_id,p.status,p.version FROM cm_pilots p WHERE (${pilotDeadlineSql})<=? ORDER BY (${pilotDeadlineSql}),p.id LIMIT ?`).bind(now,limit).all<Item>()).results;break;
    case "inquiry_core":items=(await db.prepare(`SELECT i.id,i.version FROM cm_inquiries i WHERE ${inquiryDeadlineSql}<=? ORDER BY i.last_meaningful_activity_at,i.id LIMIT ?`).bind(now,limit).all<Item>()).results;break;
    case "stalled_pilots":items=(await db.prepare("SELECT id,status,version FROM cm_pilots WHERE status IN ('draft','active') AND updated_at<=? ORDER BY updated_at,id LIMIT ?").bind(now-90*DAY,limit).all<Item>()).results;break;
    default:throw new ApiError(400,"INVALID_MAINTENANCE_KIND","Choose a documented maintenance category.");
  }
  const plan={kind,generatedAt:now,limit,items};return {...plan,digest:await sha256(JSON.stringify(plan))};
}
function assertion(db:Database,now:number,ids:string[]){
  const id=opaqueId();ids.push(id);
  return db.prepare(`INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json)
    VALUES (?,'mutation_assertion','maintenance',?,?,?,json_object('guardPassed',CASE WHEN changes()=1 THEN 1 ELSE 0 END))`)
    .bind(id,opaqueId(),now,opaqueId());
}
export async function applyMaintenance(context:MaintenanceContext,reviewed:MaintenancePlan){
  ready(context);limitValue(reviewed.limit);
  if(["pilot_core","inquiry_core","stalled_pilots"].includes(reviewed.kind))throw new ApiError(409,"ERASURE_REVIEW_REQUIRED","Core erasure and stalled-pilot decisions require the scoped independent-ledger workflow, not routine cleanup.");
  if(context.now()<reviewed.generatedAt||context.now()-reviewed.generatedAt>300000)throw new ApiError(409,"MAINTENANCE_PLAN_EXPIRED","Generate and review a fresh maintenance plan.");
  // Re-query at the review instant to ensure neither IDs nor selectors were widened.
  const actual=await planMaintenance({...context,now:()=>reviewed.generatedAt},reviewed.kind,reviewed.limit);
  if(actual.digest!==reviewed.digest||await sha256(JSON.stringify({kind:reviewed.kind,generatedAt:reviewed.generatedAt,limit:reviewed.limit,items:reviewed.items}))!==reviewed.digest)
    throw new ApiError(409,"MAINTENANCE_CHANGED","The candidate set changed. Review a fresh plan.");
  const db=context.db,now=context.now();let completed=0;
  // Progress commits per candidate. An interrupted run safely starts from a fresh
  // plan; processed rows/markers are durable cursors and are no longer selected.
  for(const row of reviewed.items){
    if(context.now()-now>=10000)break;
    const statements:D1PreparedStatement[]=[];
    const assertionIds:string[]=[],assert=()=>assertion(db,now,assertionIds);
    switch(reviewed.kind){
      case "raw_evidence":
        statements.push(db.prepare("UPDATE cm_pilots SET version=version+1 WHERE id=? AND closed_at=? AND closed_at+7776000000<=?").bind(row.pilot_id,row.closed_at,now),assert(),
          db.prepare("DELETE FROM cm_observation_citations WHERE pilot_id=? AND observation_id=?").bind(row.pilot_id,row.id),
          db.prepare("UPDATE cm_observations SET response_text=NULL,response_purged_at=? WHERE id=? AND pilot_id=? AND response_purged_at IS NULL").bind(now,row.id,row.pilot_id),assert());break;
      case "sessions":statements.push(db.prepare(`DELETE FROM cm_report_sessions AS a WHERE id=? AND ${sessionExpired}`).bind(row.id,now,now,now),assert());break;
      case "idempotency":statements.push(db.prepare("DELETE FROM cm_idempotency_records WHERE id=? AND expires_at<=? AND (state!='reserved' OR lease_until<=?)").bind(row.id,now,now),assert());break;
      case "rate_buckets":statements.push(db.prepare("DELETE FROM cm_rate_limit_buckets WHERE rule=? AND subject_digest=? AND window_start=? AND expires_at<=?").bind(row.rule,row.subject_digest,row.window_start,now),assert());break;
      case "audits":statements.push(db.prepare("DELETE FROM cm_public_audits WHERE id=? AND expires_at<=?").bind(row.id,now),assert());break;
      case "unlinked_activity":statements.push(db.prepare("DELETE FROM cm_activity_events WHERE id=? AND pilot_id IS NULL AND resource_type!='inquiry' AND occurred_at<=?").bind(row.id,now-90*DAY),assert());break;
      case "consent":
        if(calendarYearEnd(Number(row.retired_at))>now)throw new ApiError(409,"MAINTENANCE_CHANGED","Consent retention has not ended.");
        statements.push(db.prepare("DELETE FROM cm_consent_versions WHERE id=? AND retired_at=? AND NOT EXISTS (SELECT 1 FROM cm_inquiries i WHERE i.consent_version_id=cm_consent_versions.id)").bind(row.id,row.retired_at),assert());break;
    }
    // Assertions contain no target/content/credential and are removed in the same
    // transaction. Routine cleanup must not create a perpetual cleanup-event loop.
    statements.push(db.prepare(`DELETE FROM cm_activity_events WHERE id IN (${assertionIds.map(()=>"?").join(",")})`).bind(...assertionIds));
    try{await db.batch(statements);completed++;}catch(error){
      if(error instanceof Error&&error.message.includes("cm_mutation_guard"))throw new ApiError(409,"MAINTENANCE_CHANGED","Cleanup stopped because a reviewed candidate changed. Re-plan; earlier completed candidates remain complete.");
      throw new ApiError(503,"MAINTENANCE_UNCERTAIN","Cleanup progress is uncertain. Re-plan from persisted state; do not assume rollback of prior candidates.");
    }
  }
  return {kind:reviewed.kind,completed,remainingMayExist:completed===reviewed.limit||completed<reviewed.items.length};
}
