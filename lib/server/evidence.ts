import { ApiError,opaqueId } from "./http.ts";
import { guard,type Operator,type OperatorContext } from "./operator-auth.ts";
import { readPilot } from "./pilots.ts";
import { createEvidence,evidenceCommit,requireEvidenceState,activeAuthor } from "./evidence-write.ts";
import type { ObservationInput,OutcomeInput,ImprovementInput,ImprovementAction } from "../evidence-contract.ts";
import { rawEvidenceExpired,pilotErasureClear,pilotDeadlineSql } from "./retention-policy.ts";

const assessment=(value:boolean|null)=>value===null?null:value?1:0;
function notFuture(value:string,now:number){if(Date.parse(value)>now)throw new ApiError(422,"FUTURE_EVIDENCE","Evidence timestamps cannot be in the future.");}

export async function createObservation(context:OperatorContext,operator:Operator,pilotId:string,input:ObservationInput,key:string,requestId:string){
  return createEvidence(context,operator,pilotId,"observation",input,key,requestId,!!input.supersedesId,async(id,now)=>{
    notFuture(input.observedAt,now);
    const pilot=await readPilot(context,pilotId);
    if(rawEvidenceExpired(pilot.closed_at,now)&&(input.responseText!==null||input.citations.length))throw new ApiError(422,"RAW_EVIDENCE_EXPIRED","Raw evidence retention has ended. Record a metadata-only correction without response text or citations.");
    const set=await context.db.prepare(`SELECT q.id FROM cm_question_set_revisions q JOIN cm_question_items i ON i.question_set_id=q.id AND i.pilot_id=q.pilot_id
      WHERE q.pilot_id=? AND q.revision=? AND q.agreement_status='agreed' AND i.question_id=?`).bind(pilotId,input.questionSetRevision,input.questionId).first<{id:string}>();
    if(!set)throw new ApiError(422,"QUESTION_UNAVAILABLE","Choose a question from an agreed revision in this pilot.");
    if(input.supersedesId&&!await context.db.prepare(`SELECT id FROM cm_observations o WHERE id=? AND pilot_id=? AND question_set_id=? AND question_id=?
      AND NOT EXISTS (SELECT 1 FROM cm_observations next WHERE next.supersedes_id=o.id)`).bind(input.supersedesId,pilotId,set.id,input.questionId).first())throw new ApiError(409,"INVALID_CORRECTION","Correct the current observation in this pilot and question revision.");
    const statements=[context.db.prepare(`INSERT INTO cm_observations
      (id,pilot_id,question_set_id,question_id,prompt_text,platform,model,collection_method,search_mode,language,market,observed_at,run_status,source_reference,response_text,mentioned,recommended,cited,failure_reason,supersedes_id,correction_reason,created_at,created_by_operator_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .bind(id,pilotId,set.id,input.questionId,input.promptText,input.platform,input.model,input.collectionMethod,input.searchMode,input.language,input.market,Date.parse(input.observedAt),input.runStatus,input.sourceReference,input.responseText,assessment(input.mentioned),assessment(input.recommended),assessment(input.cited),input.failureReason,input.supersedesId??null,input.correctionReason??null,now,operator.id),
      guard(context,operator,requestId,"observation",id,pilotId,now),
      ...input.citations.map((citation,i)=>context.db.prepare("INSERT INTO cm_observation_citations (id,pilot_id,observation_id,position,url,label) VALUES (?,?,?,?,?,?)").bind(opaqueId(),pilotId,id,i+1,citation.url,citation.label??null))];
    return {statements,requiresRawRetention:input.responseText!==null||input.citations.length>0};
  });
}

export async function createOutcome(context:OperatorContext,operator:Operator,pilotId:string,input:OutcomeInput,key:string,requestId:string){
  return createEvidence(context,operator,pilotId,"outcome",input,key,requestId,!!input.supersedesId,async(id,now)=>{
    notFuture(input.periodEnd,now);
    if(input.supersedesId&&!await context.db.prepare(`SELECT id FROM cm_outcomes o WHERE id=? AND pilot_id=? AND metric=? AND period_start=? AND period_end=? AND source_reference=?
      AND NOT EXISTS (SELECT 1 FROM cm_outcomes next WHERE next.supersedes_id=o.id)`)
      .bind(input.supersedesId,pilotId,input.metric,Date.parse(input.periodStart),Date.parse(input.periodEnd),input.sourceReference).first())throw new ApiError(409,"INVALID_CORRECTION","Correct the current outcome from this same metric, period and source.");
    return {statements:[context.db.prepare(`INSERT INTO cm_outcomes
      (id,pilot_id,period_start,period_end,metric,value,source_reference,method,definition,limitations,missing_reason,supersedes_id,correction_reason,created_at,created_by_operator_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(id,pilotId,Date.parse(input.periodStart),Date.parse(input.periodEnd),input.metric,input.value,input.sourceReference,input.method,input.definition,input.limitations,input.missingReason,input.supersedesId??null,input.correctionReason??null,now,operator.id),guard(context,operator,requestId,"outcome",id,pilotId,now)]};
  });
}

export async function createImprovement(context:OperatorContext,operator:Operator,pilotId:string,input:ImprovementInput,key:string,requestId:string){
  return createEvidence(context,operator,pilotId,"improvement",input,key,requestId,false,async(id,now)=>{
    const used=(await context.db.prepare("SELECT slot FROM cm_improvements WHERE pilot_id=?").bind(pilotId).all<{slot:number}>()).results;
    const slot=[1,2,3].find(value=>!used.some(row=>row.slot===value));
    if(!slot)throw new ApiError(409,"IMPROVEMENT_LIMIT","The pilot already has three logical improvements. Revise an existing one instead.");
    const revisionId=opaqueId();
    return {extra:{version:1,revisionId,state:"proposed"},statements:[
      context.db.prepare("INSERT INTO cm_improvements (id,pilot_id,slot,version,created_at,updated_at,created_by_operator_id) VALUES (?,?,?,1,?,?,?)").bind(id,pilotId,slot,now,now,operator.id),
      context.db.prepare("INSERT INTO cm_improvement_revisions (id,pilot_id,improvement_id,revision,page_url,rationale,proposed_change,created_at,created_by_operator_id) VALUES (?,?,?,1,?,?,?,?,?)").bind(revisionId,pilotId,id,input.pageUrl,input.rationale,input.proposedChange,now,operator.id),
      context.db.prepare("UPDATE cm_improvements SET current_revision_id=? WHERE id=? AND pilot_id=?").bind(revisionId,id,pilotId),guard(context,operator,requestId,"improvement",id,pilotId,now),
    ]};
  });
}

type ChangeRow={id:string;pilot_id:string;version:number;current_revision_id:string};
export async function changeImprovement(context:OperatorContext,operator:Operator,pilotId:string,changeId:string,input:ImprovementAction,version:number,requestId:string){
  const pilot=await readPilot(context,pilotId);
  const correction=input.action!=="revise"&&!!input.supersedesId;
  requireEvidenceState(pilot.status,correction);
  const change=await context.db.prepare("SELECT id,pilot_id,version,current_revision_id FROM cm_improvements WHERE id=? AND pilot_id=?").bind(changeId,pilotId).first<ChangeRow>();
  if(!change)throw new ApiError(404,"NOT_FOUND","Improvement unavailable.");
  if(change.version!==version)throw new ApiError(412,"STALE_RESOURCE","Refresh the improvement before recording this action.");
  const now=context.now?.()??Date.now();
  let revisionId=change.current_revision_id;let evidenceId:string|null=null;
  const statements:D1PreparedStatement[]=[
    context.db.prepare(`UPDATE cm_pilots AS p SET version=version+1,updated_at=? WHERE id=? AND version=? AND status=? AND ${activeAuthor} AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?`).bind(now,pilotId,pilot.version,pilot.status,operator.id,operator.version,now),
    guard(context,operator,requestId,"pilot",pilotId,pilotId,now),
    context.db.prepare("UPDATE cm_improvements SET version=version+1,updated_at=? WHERE id=? AND pilot_id=? AND version=?").bind(now,changeId,pilotId,version),
    guard(context,operator,requestId,"improvement",changeId,pilotId,now),
  ];
  if(input.action==="revise"){
    revisionId=opaqueId();
    statements.push(context.db.prepare(`INSERT INTO cm_improvement_revisions (id,pilot_id,improvement_id,revision,page_url,rationale,proposed_change,created_at,created_by_operator_id)
      SELECT ?,?,?,coalesce(max(revision),0)+1,?,?,?,?,? FROM cm_improvement_revisions WHERE improvement_id=? AND pilot_id=?`)
      .bind(revisionId,pilotId,changeId,input.pageUrl,input.rationale,input.proposedChange,now,operator.id,changeId,pilotId),
      context.db.prepare("UPDATE cm_improvements SET current_revision_id=? WHERE id=? AND pilot_id=?").bind(revisionId,changeId,pilotId),guard(context,operator,requestId,"improvement",changeId,pilotId,now));
  }else{
    revisionId=input.revisionId;
    if(!await context.db.prepare("SELECT id FROM cm_improvement_revisions WHERE id=? AND pilot_id=? AND improvement_id=?").bind(revisionId,pilotId,changeId).first())throw new ApiError(422,"REVISION_UNAVAILABLE","Choose a revision belonging to this improvement.");
    if(!correction&&revisionId!==change.current_revision_id)throw new ApiError(409,"REVISION_NOT_CURRENT","Normal approval/publication records must target the current proposal revision.");
    evidenceId=opaqueId();
    if(input.action==="approve"){
      notFuture(input.approvedAt,now);
      if(input.supersedesId&&!await context.db.prepare(`SELECT id FROM cm_change_approvals a WHERE id=? AND pilot_id=? AND improvement_revision_id=?
        AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id)`).bind(input.supersedesId,pilotId,revisionId).first())throw new ApiError(409,"INVALID_CORRECTION","Correct the current approval for this exact revision.");
      statements.push(context.db.prepare("INSERT INTO cm_change_approvals (id,pilot_id,improvement_revision_id,customer_approver,approved_at,evidence_reference,supersedes_id,correction_reason,created_at,created_by_operator_id) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(evidenceId,pilotId,revisionId,input.customerApprover,Date.parse(input.approvedAt),input.evidenceReference,input.supersedesId??null,input.correctionReason??null,now,operator.id),guard(context,operator,requestId,"approval",evidenceId,pilotId,now));
    }else{
      notFuture(input.publishedAt,now);
      const approval=await context.db.prepare(`SELECT approved_at FROM cm_change_approvals a WHERE id=? AND pilot_id=? AND improvement_revision_id=?
        AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id)`).bind(input.approvalId,pilotId,revisionId).first<{approved_at:number}>();
      if(!approval)throw new ApiError(409,"APPROVAL_REQUIRED","Publication needs a current approval for this exact revision.");
      if(Date.parse(input.publishedAt)<approval.approved_at)throw new ApiError(422,"INVALID_CHRONOLOGY","Publication cannot precede its customer approval.");
      if(input.supersedesId&&!await context.db.prepare(`SELECT id FROM cm_change_publications p WHERE id=? AND pilot_id=? AND improvement_revision_id=?
        AND NOT EXISTS (SELECT 1 FROM cm_change_publications n WHERE n.supersedes_id=p.id)`).bind(input.supersedesId,pilotId,revisionId).first())throw new ApiError(409,"INVALID_CORRECTION","Correct the current publication evidence for this exact revision.");
      statements.push(context.db.prepare(`INSERT INTO cm_change_publications (id,pilot_id,improvement_revision_id,approval_id,published_at,evidence_reference,supersedes_id,correction_reason,created_at,created_by_operator_id)
        SELECT ?,?,?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM cm_change_approvals a WHERE a.id=? AND a.pilot_id=? AND a.improvement_revision_id=? AND a.approved_at<=?
        AND NOT EXISTS (SELECT 1 FROM cm_change_approvals n WHERE n.supersedes_id=a.id))`)
        .bind(evidenceId,pilotId,revisionId,input.approvalId,Date.parse(input.publishedAt),input.evidenceReference,input.supersedesId??null,input.correctionReason??null,now,operator.id,input.approvalId,pilotId,revisionId,Date.parse(input.publishedAt)),guard(context,operator,requestId,"publication",evidenceId,pilotId,now));
    }
  }
  try{await evidenceCommit(context,statements);}catch(error){if(error instanceof ApiError&&error.code==="EVIDENCE_CHANGED")throw new ApiError(412,"STALE_RESOURCE",error.message);throw error;}
  return {id:changeId,pilotId,version:version+1,revisionId,evidenceId};
}
