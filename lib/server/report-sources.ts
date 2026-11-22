import { z } from "zod";
import { ApiError } from "./http.ts";
import type { Database } from "./operator-auth.ts";
import type { ReportInput } from "../report-contract.ts";
import type { ReportObservation,ReportImprovement,ReportOutcome,ReportFinding } from "../report-projection.ts";
type Row=Record<string,string|number|null>;
const iso=(v:unknown)=>new Date(Number(v)).toISOString();
const flag=(v:unknown)=>v===null?null:v===1;
async function selected(db:Database,pilotId:string,ids:string[],sql:(placeholders:string)=>string){
  const chunks:string[][]=[];for(let start=0;start<ids.length;start+=40)chunks.push(ids.slice(start,start+40));
  const results=chunks.length?await db.batch<Row>(chunks.map(chunk=>db.prepare(sql(chunk.map(()=>"?").join(","))).bind(pilotId,...chunk))):[];
  const rows=results.flatMap(r=>r.results);
  if(rows.length!==ids.length)throw new ApiError(422,"EVIDENCE_UNAVAILABLE","Select current evidence belonging to this pilot. Superseded or missing records cannot be reported.");
  return rows;
}
const validPublication=`FROM cm_change_publications pub JOIN cm_change_approvals a ON a.id=pub.approval_id AND a.pilot_id=pub.pilot_id AND a.improvement_revision_id=pub.improvement_revision_id
 WHERE pub.pilot_id=r.pilot_id AND pub.improvement_revision_id=r.id AND pub.published_at>=a.approved_at
 AND NOT EXISTS (SELECT 1 FROM cm_change_publications n WHERE n.supersedes_id=pub.id)
 AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id) ORDER BY pub.published_at DESC,pub.id DESC LIMIT 1`;
const findingSchema=z.object({id:z.string(),label:z.string(),category:z.enum(["Access","Content","Structure"]),status:z.enum(["pass","review","unknown"]),evidence:z.string(),action:z.string()});
export async function reportableAudit(db:Database,pilot:{inquiry_id:string;website_origin:string},now:number){
  const audit=await db.prepare(`SELECT a.id,a.checked_at,a.check_version,a.expires_at,a.findings_json FROM cm_public_audits a JOIN cm_inquiries i ON i.audit_id=a.id
    WHERE i.id=? AND a.website_origin=? AND a.expires_at>? AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=a.id AND d.authorized_by IS NOT NULL AND d.state IN ('authorized','in_progress','completed','failed'))`)
    .bind(pilot.inquiry_id,pilot.website_origin,now).first<{id:string;checked_at:number;check_version:string;expires_at:number;findings_json:string}>();
  if(!audit)return null;
  const parsed=z.array(findingSchema).max(50).safeParse(JSON.parse(audit.findings_json));
  if(!parsed.success)throw new ApiError(503,"AUDIT_SOURCE_UNAVAILABLE","Attached audit findings cannot be loaded safely.");
  return {id:audit.id,checkedAt:iso(audit.checked_at),checkVersion:audit.check_version,expiresAt:iso(audit.expires_at),findings:parsed.data};
}
export async function reportSources(db:Database,pilot:{id:string;inquiry_id:string;website_origin:string},input:ReportInput,now:number){
  const [observations,revisions,outcomes]=await Promise.all([
    selected(db,pilot.id,[...input.baselineObservationIds,...input.followupObservationIds],list=>`SELECT o.id,o.question_id,q.revision AS question_revision,o.prompt_text,o.platform,o.model,o.collection_method,o.search_mode,o.language,o.market,o.observed_at,o.run_status,o.mentioned,o.recommended,o.cited FROM cm_observations o JOIN cm_question_set_revisions q ON q.id=o.question_set_id AND q.pilot_id=o.pilot_id WHERE o.pilot_id=? AND o.id IN (${list}) AND NOT EXISTS (SELECT 1 FROM cm_observations n WHERE n.supersedes_id=o.id)`),
    selected(db,pilot.id,input.improvementRevisionIds,list=>`SELECT r.id,r.revision,r.page_url,r.rationale,r.proposed_change,r.created_at,i.slot,(i.current_revision_id=r.id) AS is_current,
      coalesce((SELECT a.approved_at ${validPublication}),(SELECT max(a.approved_at) FROM cm_change_approvals a WHERE a.pilot_id=r.pilot_id AND a.improvement_revision_id=r.id AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id))) AS approved_at,
      (SELECT pub.published_at ${validPublication}) AS published_at FROM cm_improvement_revisions r JOIN cm_improvements i ON i.id=r.improvement_id AND i.pilot_id=r.pilot_id WHERE r.pilot_id=? AND r.id IN (${list})`),
    selected(db,pilot.id,input.outcomes.map(o=>o.id),list=>`SELECT o.id,o.metric,o.period_start,o.period_end,o.value,o.method,o.definition,o.limitations,o.missing_reason FROM cm_outcomes o WHERE o.pilot_id=? AND o.id IN (${list}) AND NOT EXISTS (SELECT 1 FROM cm_outcomes n WHERE n.supersedes_id=o.id)`),
  ]);
  const start=Date.parse(input.periodStart),end=Date.parse(input.periodEnd);
  if(observations.some(o=>Number(o.observed_at)<start||Number(o.observed_at)>=end)||outcomes.some(o=>Number(o.period_start)<start||Number(o.period_end)>end))throw new ApiError(422,"OUTSIDE_REPORT_PERIOD","Selected observation times and complete outcome periods must fit inside the report period.");
  const findings:ReportFinding[]=[];
  for(const selection of input.auditFindings){
    // Only the audit attached to this pilot's inquiry can supply findings.
    const audit=await db.prepare(`SELECT a.id,a.checked_at,a.check_version,a.findings_json FROM cm_public_audits a JOIN cm_inquiries i ON i.audit_id=a.id
      WHERE i.id=? AND a.id=? AND a.website_origin=? AND a.expires_at>?
      AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=a.id AND d.authorized_by IS NOT NULL AND d.state!='requested')`)
      .bind(pilot.inquiry_id,selection.auditId,pilot.website_origin,now).first<{id:string;checked_at:number;check_version:string;findings_json:string}>();
    if(!audit)throw new ApiError(422,"AUDIT_UNAVAILABLE","Choose an unexpired audit attached to this pilot's inquiry.");
    const all=z.array(findingSchema).parse(JSON.parse(audit.findings_json));
    for(const id of selection.findingIds){const f=all.find(row=>row.id===id);if(!f)throw new ApiError(422,"FINDING_UNAVAILABLE","The selected audit finding is unavailable.");findings.push({auditId:audit.id,checkedAt:iso(audit.checked_at),checkVersion:audit.check_version,id:f.id,label:f.label,category:f.category,status:f.status,evidence:f.evidence,action:f.action});}
  }
  return {
    observations:observations.map(o=>({id:String(o.id),questionId:String(o.question_id),questionSetRevision:Number(o.question_revision),promptText:String(o.prompt_text),platform:String(o.platform),model:o.model===null?null:String(o.model),collectionMethod:String(o.collection_method),searchMode:String(o.search_mode),language:String(o.language),market:String(o.market),observedAt:iso(o.observed_at),runStatus:String(o.run_status),mentioned:flag(o.mentioned),recommended:flag(o.recommended),cited:flag(o.cited)} satisfies ReportObservation)),
    improvements:revisions.map(r=>({id:String(r.id),slot:Number(r.slot),revision:Number(r.revision),pageUrl:String(r.page_url),rationale:String(r.rationale),proposedChange:String(r.proposed_change),isCurrentRevision:r.is_current===1,state:r.published_at!==null?"published":r.approved_at!==null?"approved":"proposed",approvedAt:r.approved_at===null?null:iso(r.approved_at),publishedAt:r.published_at===null?null:iso(r.published_at)} satisfies ReportImprovement)),
    outcomes:outcomes.map(o=>({id:String(o.id),metric:String(o.metric),periodStart:iso(o.period_start),periodEnd:iso(o.period_end),value:o.value===null?null:Number(o.value),method:String(o.method),definition:String(o.definition),limitations:String(o.limitations),missingReason:o.missing_reason===null?null:String(o.missing_reason)} satisfies ReportOutcome)),findings,
  };
}
