import { z } from "zod";
import { opaqueIdSchema } from "../operator-contract.ts";
import { ApiError,sha256 } from "./http.ts";
import { readPilot } from "./pilots.ts";
import type { OperatorContext } from "./operator-auth.ts";
import { rawEvidenceExpired } from "./retention-policy.ts";

type Row=Record<string,string|number|null>;
type Cursor={at:number;id:string;signature:string};
const iso=(value:unknown)=>value===null?null:new Date(Number(value)).toISOString();
const bool=(value:unknown)=>value===null?null:value===1;
async function options(request:Request,pilotId:string,kind:string,allowed:string[]){
  const p=new URL(request.url).searchParams;
  for(const key of p.keys())if(!["limit","cursor",...allowed].includes(key)||p.getAll(key).length!==1)throw new ApiError(422,"INVALID_FILTER","Unsupported or duplicate evidence filter.");
  const limit=p.get("limit")??"20";if(!/^\d+$/.test(limit)||Number(limit)<1||Number(limit)>50)throw new ApiError(422,"INVALID_LIMIT","Limit must be between 1 and 50.");
  const filters=Object.fromEntries(allowed.map(key=>[key,p.get(key)??""]));
  const signature=await sha256(JSON.stringify([pilotId,kind,filters]));let cursor:Cursor|null=null;
  if(p.has("cursor"))try{const raw=p.get("cursor")!;if(raw.length>512||!/^[a-zA-Z0-9_-]+$/.test(raw))throw new Error();cursor=z.object({at:z.number().int().nonnegative(),id:opaqueIdSchema,signature:z.literal(signature)}).strict().parse(JSON.parse(atob(raw.replaceAll("-","+").replaceAll("_","/"))));}catch{throw new ApiError(422,"INVALID_CURSOR","Use the cursor returned for this pilot and filter.");}
  return {limit:Number(limit),filters,signature,cursor};
}
function page(rows:Row[],opts:{limit:number;signature:string},timeField:string){
  const selected=rows.slice(0,opts.limit);const last=selected.at(-1);
  const nextCursor=rows.length>opts.limit&&last?btoa(JSON.stringify({at:last[timeField],id:last.id,signature:opts.signature})).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,""):null;
  return {selected,page:{nextCursor}};
}
function history(value:string){if(!["","true","false"].includes(value))throw new ApiError(422,"INVALID_FILTER","History must be true or false.");return value==="true"?1:0;}
function dateFilter(value:string){if(!value)return null;if(!z.string().datetime({offset:true}).safeParse(value).success)throw new ApiError(422,"INVALID_FILTER","Use an ISO timestamp with a timezone.");return Date.parse(value);}

export async function readObservations(request:Request,context:OperatorContext,pilotId:string){
  const pilot=await readPilot(context,pilotId);const expired=rawEvidenceExpired(pilot.closed_at,context.now?.()??Date.now());const opts=await options(request,pilotId,"observations",["questionId","platform","from","to","history"]);
  const f=opts.filters,from=dateFilter(f.from),to=dateFilter(f.to);
  if(f.questionId&&!opaqueIdSchema.safeParse(f.questionId).success)throw new ApiError(422,"INVALID_FILTER","Invalid question ID.");
  if(f.platform.length>240||(from!==null&&to!==null&&from>=to))throw new ApiError(422,"INVALID_FILTER","Invalid platform or date range.");
  const rows=(await context.db.prepare(`SELECT o.*,q.revision AS question_revision,n.id AS superseded_by FROM cm_observations o
    JOIN cm_question_set_revisions q ON q.id=o.question_set_id AND q.pilot_id=o.pilot_id
    LEFT JOIN cm_observations n ON n.supersedes_id=o.id WHERE o.pilot_id=? AND (?=1 OR n.id IS NULL)
    AND (?='' OR o.question_id=?) AND (?='' OR o.platform=?) AND (? IS NULL OR o.observed_at>=?) AND (? IS NULL OR o.observed_at<?)
    AND (? IS NULL OR o.observed_at<? OR (o.observed_at=? AND o.id<?)) ORDER BY o.observed_at DESC,o.id DESC LIMIT ?`)
    .bind(pilotId,history(f.history),f.questionId,f.questionId,f.platform,f.platform,from,from,to,to,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<Row>()).results;
  const result=page(rows,opts,"observed_at");
  const citations=!expired&&result.selected.length?await context.db.batch<Row>(result.selected.map(row=>context.db.prepare("SELECT url,label FROM cm_observation_citations WHERE pilot_id=? AND observation_id=? ORDER BY position").bind(pilotId,row.id))):[];
  return {data:result.selected.map((r,i)=>({id:r.id,pilotId,questionSetId:r.question_set_id,questionSetRevision:r.question_revision,questionId:r.question_id,promptText:r.prompt_text,platform:r.platform,model:r.model,collectionMethod:r.collection_method,searchMode:r.search_mode,language:r.language,market:r.market,observedAt:iso(r.observed_at),runStatus:r.run_status,sourceReference:r.source_reference,responseText:expired||r.response_purged_at!==null?null:r.response_text,citations:expired||r.response_purged_at!==null?[]:citations[i].results,mentioned:bool(r.mentioned),recommended:bool(r.recommended),cited:bool(r.cited),failureReason:r.failure_reason,supersedesId:r.supersedes_id,supersededBy:r.superseded_by,correctionReason:r.correction_reason,responsePurgedAt:iso(r.response_purged_at),responseAvailability:r.response_purged_at!==null?"purged":expired?"expired_pending_purge":"retained",createdAt:iso(r.created_at)})),page:result.page};
}

export async function readOutcomes(request:Request,context:OperatorContext,pilotId:string){
  await readPilot(context,pilotId);const opts=await options(request,pilotId,"outcomes",["metric","history"]);const f=opts.filters;
  if(f.metric&&!["ai_referral_visits","qualified_leads"].includes(f.metric))throw new ApiError(422,"INVALID_FILTER","Unsupported outcome metric.");
  const rows=(await context.db.prepare(`SELECT o.*,n.id AS superseded_by FROM cm_outcomes o LEFT JOIN cm_outcomes n ON n.supersedes_id=o.id
    WHERE o.pilot_id=? AND (?=1 OR n.id IS NULL) AND (?='' OR o.metric=?)
    AND (? IS NULL OR o.period_start<? OR (o.period_start=? AND o.id<?)) ORDER BY o.period_start DESC,o.id DESC LIMIT ?`)
    .bind(pilotId,history(f.history),f.metric,f.metric,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<Row>()).results;
  const result=page(rows,opts,"period_start");
  return {data:result.selected.map(r=>({id:r.id,pilotId,periodStart:iso(r.period_start),periodEnd:iso(r.period_end),metric:r.metric,value:r.value,sourceReference:r.source_reference,method:r.method,definition:r.definition,limitations:r.limitations,missingReason:r.missing_reason,supersedesId:r.supersedes_id,supersededBy:r.superseded_by,correctionReason:r.correction_reason,createdAt:iso(r.created_at)})),page:result.page};
}

const revisionState=`CASE WHEN EXISTS (SELECT 1 FROM cm_change_publications p JOIN cm_change_approvals a ON a.id=p.approval_id AND a.pilot_id=p.pilot_id AND a.improvement_revision_id=p.improvement_revision_id
  WHERE p.improvement_revision_id=r.id AND p.pilot_id=r.pilot_id AND p.published_at>=a.approved_at
    AND NOT EXISTS (SELECT 1 FROM cm_change_publications n WHERE n.supersedes_id=p.id) AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id)) THEN 'published'
  WHEN EXISTS (SELECT 1 FROM cm_change_approvals a WHERE a.improvement_revision_id=r.id AND a.pilot_id=r.pilot_id AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id)) THEN 'approved' ELSE 'proposed' END`;
const revisionProjection=(r:Row)=>({id:r.id,revision:r.revision,pageUrl:r.page_url,rationale:r.rationale,proposedChange:r.proposed_change,state:r.state,createdAt:iso(r.created_at)});
export async function readImprovements(request:Request,context:OperatorContext,pilotId:string){
  await readPilot(context,pilotId);const opts=await options(request,pilotId,"improvements",["view","changeId","revisionId"]);
  const view=opts.filters.view||"overview";
  if(view==="overview"){
    if(opts.cursor||opts.filters.changeId||opts.filters.revisionId)throw new ApiError(422,"INVALID_FILTER","Use a history view to paginate or filter improvement evidence.");
    const rows=(await context.db.prepare(`SELECT i.id AS change_id,i.slot,i.version,i.current_revision_id,r.*,${revisionState} AS state
      FROM cm_improvements i JOIN cm_improvement_revisions r ON r.id=i.current_revision_id AND r.pilot_id=i.pilot_id AND r.improvement_id=i.id WHERE i.pilot_id=? ORDER BY i.slot LIMIT 3`).bind(pilotId).all<Row>()).results;
    return {data:rows.map(r=>({id:r.change_id,pilotId,slot:r.slot,version:r.version,currentRevision:revisionProjection(r)})),page:{nextCursor:null}};
  }
  if(view==="revisions"){
    if(!opaqueIdSchema.safeParse(opts.filters.changeId).success||opts.filters.revisionId)throw new ApiError(422,"INVALID_FILTER","Specify one improvement ID for revision history.");
    const exists=await context.db.prepare("SELECT id FROM cm_improvements WHERE id=? AND pilot_id=?").bind(opts.filters.changeId,pilotId).first();
    if(!exists)throw new ApiError(404,"NOT_FOUND","Improvement unavailable.");
    const rows=(await context.db.prepare(`SELECT r.*,${revisionState} AS state FROM cm_improvement_revisions r WHERE r.pilot_id=? AND r.improvement_id=?
      AND (? IS NULL OR r.created_at<? OR (r.created_at=? AND r.id<?)) ORDER BY r.created_at DESC,r.id DESC LIMIT ?`)
      .bind(pilotId,opts.filters.changeId,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<Row>()).results;
    const result=page(rows,opts,"created_at");return {data:result.selected.map(revisionProjection),page:result.page};
  }
  if(!["approvals","publications"].includes(view)||!opaqueIdSchema.safeParse(opts.filters.revisionId).success||opts.filters.changeId)throw new ApiError(422,"INVALID_FILTER","Use an approvals/publications view with its revision ID.");
  if(!await context.db.prepare("SELECT id FROM cm_improvement_revisions WHERE id=? AND pilot_id=?").bind(opts.filters.revisionId,pilotId).first())throw new ApiError(404,"NOT_FOUND","Revision unavailable.");
  const table=view==="approvals"?"cm_change_approvals":"cm_change_publications";
  const rows=(await context.db.prepare(`SELECT e.*,n.id AS superseded_by FROM ${table} e LEFT JOIN ${table} n ON n.supersedes_id=e.id WHERE e.pilot_id=? AND e.improvement_revision_id=?
    AND (? IS NULL OR e.created_at<? OR (e.created_at=? AND e.id<?)) ORDER BY e.created_at DESC,e.id DESC LIMIT ?`)
    .bind(pilotId,opts.filters.revisionId,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<Row>()).results;
  const result=page(rows,opts,"created_at");
  return {data:result.selected.map(r=>({id:r.id,pilotId,revisionId:r.improvement_revision_id,...(view==="approvals"?{customerApprover:r.customer_approver,approvedAt:iso(r.approved_at)}:{approvalId:r.approval_id,publishedAt:iso(r.published_at)}),evidenceReference:r.evidence_reference,supersedesId:r.supersedes_id,supersededBy:r.superseded_by,correctionReason:r.correction_reason,createdAt:iso(r.created_at)})),page:result.page};
}
