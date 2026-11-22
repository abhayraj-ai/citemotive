import { ApiError, opaqueId, digest } from "./http.ts";
import { guard, requireOperator, type Operator, type OperatorContext } from "./operator-auth.ts";
import { reserveOperation } from "./inquiries.ts";
import type { PilotCreate,PilotUpdate,QuestionSetInput,InquiryUpdate } from "../operator-contract.ts";
import { requireRetainedInquiry,inquiryErasureClear,inquiryDeadlineSql,pilotErasureClear,pilotDeadlineSql } from "./retention-policy.ts";

export type PilotRow={id:string;inquiry_id:string;customer_name:string;website_origin:string;scope_summary:string;status:"draft"|"active"|"completed"|"cancelled";active_agreement_id:string|null;current_question_set_id:string|null;question_set_version:number;version:number;closed_at:number|null;created_at:number;updated_at:number};
export function projectPilot(row:PilotRow){return {id:row.id,inquiryId:row.inquiry_id,customerName:row.customer_name,websiteUrl:row.website_origin,scopeSummary:row.scope_summary,status:row.status,activeAgreementId:row.active_agreement_id,currentQuestionSetId:row.current_question_set_id,questionSetVersion:row.question_set_version,version:row.version,closedAt:row.closed_at===null?null:new Date(row.closed_at).toISOString(),createdAt:new Date(row.created_at).toISOString(),updatedAt:new Date(row.updated_at).toISOString()};}
export async function readPilot(context:OperatorContext,id:string){
  const row=await context.db.prepare(`SELECT p.* FROM cm_pilots p WHERE p.id=? AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?`).bind(id,context.now?.()??Date.now()).first<PilotRow>();
  if(!row)throw new ApiError(404,"NOT_FOUND","Pilot unavailable.");return row;
}
function editable(pilot:PilotRow){if(pilot.status==="completed"||pilot.status==="cancelled")throw new ApiError(409,"PILOT_CLOSED","This pilot is closed. Normal changes are no longer allowed.");}
async function commit(context:OperatorContext,statements:D1PreparedStatement[]){
  try{await context.db.batch(statements);}catch(error){
    if(error instanceof Error&&error.message.includes("cm_mutation_guard")){
      await requireOperator(context);
      throw new ApiError(412,"STALE_RESOURCE","The resource changed. Refresh it and review the current state before retrying.");
    }
    throw error;
  }
}
const activeOperator="EXISTS (SELECT 1 FROM cm_operators WHERE id=? AND active=1 AND version=?)";

export async function createPilot(context:OperatorContext,operator:Operator,input:PilotCreate,key:string,requestId:string){
  const now=context.now?.()??Date.now();const scope=`POST:/api/v1/operator/pilots:${operator.id}`;
  await requireRetainedInquiry(context.db,input.inquiryId,now);
  const reservation=await reserveOperation<{data:ReturnType<typeof projectPilot>;requestId:string}>(context.db,await digest(context.secret,JSON.stringify([scope,"key",key])),await digest(context.secret,JSON.stringify([scope,"body",input])),now,scope);
  if("replay" in reservation){await readPilot(context,reservation.replay.data.id);return {body:reservation.replay,status:reservation.status};}
  const lease=reservation.lease,id=opaqueId();
  const body={data:projectPilot({id,inquiry_id:input.inquiryId,customer_name:input.customerName,website_origin:input.websiteUrl,scope_summary:input.scopeSummary,status:"draft",active_agreement_id:null,current_question_set_id:null,question_set_version:0,version:1,closed_at:null,created_at:now,updated_at:now}),requestId};
  try{
    if(!await context.db.prepare("SELECT id FROM cm_inquiries WHERE id=?").bind(input.inquiryId).first())throw new ApiError(422,"INVALID_INQUIRY","Choose an existing inquiry.");
    await commit(context,[
      context.db.prepare(`UPDATE cm_inquiries AS i SET status='converted',version=version+1,updated_at=?,last_meaningful_activity_at=? WHERE id=? AND ${activeOperator} AND ${inquiryErasureClear} AND ${inquiryDeadlineSql}>?
        AND EXISTS (SELECT 1 FROM cm_idempotency_records WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?)`)
        .bind(now,now,input.inquiryId,operator.id,operator.version,now,lease.id,lease.generation,now,now),
      guard(context,operator,requestId,"inquiry",input.inquiryId,null,now),
      context.db.prepare(`INSERT INTO cm_pilots (id,inquiry_id,customer_name,website_origin,scope_summary,status,question_set_version,version,created_at,updated_at,created_by_operator_id)
        VALUES (?,?,?,?,?,'draft',0,1,?,?,?)`).bind(id,input.inquiryId,input.customerName,input.websiteUrl,input.scopeSummary,now,now,operator.id),
      guard(context,operator,requestId,"pilot",id,id,now),
      context.db.prepare(`UPDATE cm_idempotency_records SET state='completed',resource_type='pilot',resource_id=?,response_status=201,response_json=?
        WHERE id=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?`).bind(id,JSON.stringify(body),lease.id,lease.generation,now,now),
      guard(context,operator,requestId,"pilot",id,id,now),
    ]);
    return {body,status:201};
  }catch(error){
    try{await context.db.prepare("UPDATE cm_idempotency_records SET state='retryable' WHERE id=? AND lease_generation=? AND state='reserved'").bind(lease.id,lease.generation).run();}catch{/* Lease expiry is the fallback. */}
    throw error;
  }
}

export async function updateInquiry(context:OperatorContext,operator:Operator,id:string,input:InquiryUpdate,version:number,requestId:string){
  const current=await requireRetainedInquiry(context.db,id,context.now?.()??Date.now());
  if(current.version!==version)throw new ApiError(412,"STALE_RESOURCE","Refresh the inquiry before editing it.");
  if(input.status==="converted"&&!await context.db.prepare("SELECT id FROM cm_pilots WHERE inquiry_id=? LIMIT 1").bind(id).first())throw new ApiError(409,"PILOT_REQUIRED","Create a pilot before marking this inquiry converted.");
  const now=context.now?.()??Date.now();
  const statements=[context.db.prepare(`UPDATE cm_inquiries AS i SET status=?,version=version+1,updated_at=?,last_meaningful_activity_at=? WHERE id=? AND version=? AND ${activeOperator} AND ${inquiryErasureClear} AND ${inquiryDeadlineSql}>?
    AND (? != 'converted' OR EXISTS (SELECT 1 FROM cm_pilots WHERE inquiry_id=?))`).bind(input.status??current.status,now,now,id,version,operator.id,operator.version,now,input.status??current.status,id),guard(context,operator,requestId,"inquiry",id,null,now)];
  if(input.note)statements.push(context.db.prepare("INSERT INTO cm_inquiry_notes (id,inquiry_id,note,created_at,created_by_operator_id) VALUES (?,?,?,?,?)").bind(opaqueId(),id,input.note,now,operator.id));
  await commit(context,statements);return {id,status:input.status??current.status,version:version+1};
}

export async function updatePilot(context:OperatorContext,operator:Operator,id:string,input:PilotUpdate,version:number,requestId:string){
  const pilot=await readPilot(context,id);editable(pilot);
  if(pilot.version!==version)throw new ApiError(412,"STALE_RESOURCE","Refresh the pilot before editing it.");
  const scopeChanged=(input.scopeSummary!==undefined&&input.scopeSummary!==pilot.scope_summary)||(input.websiteUrl!==undefined&&input.websiteUrl!==pilot.website_origin);
  if(scopeChanged&&pilot.status!=="draft")throw new ApiError(409,"SCOPE_LOCKED","Active pilot scope is fixed. Do not silently change an agreed engagement.");
  if(input.agreement&&pilot.status!=="draft")throw new ApiError(409,"AGREEMENT_LOCKED","Record agreements while the pilot is a draft.");
  const target=input.status??pilot.status;
  if((target==="active"&&pilot.status!=="draft")||(target==="completed"&&pilot.status!=="active"))throw new ApiError(409,"INVALID_TRANSITION","That pilot transition is not allowed.");
  const now=context.now?.()??Date.now();
  if(input.agreement&&Date.parse(input.agreement.confirmedAt)>now)throw new ApiError(422,"INVALID_AGREEMENT","Approval time cannot be in the future.");
  if(target==="active"){
    const eligible=await context.db.prepare(`SELECT q.id FROM cm_question_set_revisions q WHERE q.id=? AND q.pilot_id=? AND q.agreement_status='agreed'
      AND (SELECT count(*) FROM cm_question_items WHERE question_set_id=q.id AND pilot_id=q.pilot_id)=25`).bind(pilot.current_question_set_id,id).first();
    if(!eligible||(!input.agreement&&!pilot.active_agreement_id))throw new ApiError(409,"ACTIVATION_REQUIREMENTS","Activation needs a recorded agreement and exactly 25 customer-agreed questions.");
  }
  const agreementId=input.agreement?opaqueId():scopeChanged?null:pilot.active_agreement_id;
  const statements:D1PreparedStatement[]=[
    context.db.prepare(`UPDATE cm_pilots AS p SET version=version+1,updated_at=? WHERE id=? AND version=? AND status IN ('draft','active') AND ${activeOperator} AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?`)
      .bind(now,id,version,operator.id,operator.version,now),guard(context,operator,requestId,"pilot",id,id,now),
  ];
  if(input.agreement){const a=input.agreement;statements.push(context.db.prepare(`INSERT INTO cm_pilot_agreements
    (id,pilot_id,revision,scope_reference,access_arrangement_reference,payment_arrangement_reference,agreed_start_date,confirmed_by,confirmed_at,created_at,created_by_operator_id)
    SELECT ?,?,coalesce(max(revision),0)+1,?,?,?,?,?,?,?,? FROM cm_pilot_agreements WHERE pilot_id=?`)
    .bind(agreementId,id,a.scopeReference,a.accessArrangementReference,a.paymentArrangementReference,a.agreedStartDate,a.confirmedBy,Date.parse(a.confirmedAt),now,operator.id,id));}
  const closedAt=target==="completed"||target==="cancelled"?now:null;
  statements.push(context.db.prepare(`UPDATE cm_pilots SET customer_name=?,website_origin=?,scope_summary=?,status=?,closed_at=?,active_agreement_id=?,current_question_set_id=?,question_set_version=? WHERE id=?
    AND (? != 'active' OR (EXISTS (SELECT 1 FROM cm_pilot_agreements WHERE id=? AND pilot_id=?)
      AND EXISTS (SELECT 1 FROM cm_question_set_revisions q WHERE q.id=? AND q.pilot_id=? AND q.agreement_status='agreed'
        AND (SELECT count(*) FROM cm_question_items WHERE question_set_id=q.id AND pilot_id=q.pilot_id)=25)))`)
    .bind(input.customerName??pilot.customer_name,input.websiteUrl??pilot.website_origin,input.scopeSummary??pilot.scope_summary,target,closedAt,agreementId,scopeChanged?null:pilot.current_question_set_id,scopeChanged?pilot.question_set_version+1:pilot.question_set_version,id,target,agreementId,id,pilot.current_question_set_id,id),guard(context,operator,requestId,"pilot",id,id,now));
  await commit(context,statements);
  return projectPilot(await readPilot(context,id));
}

export async function saveQuestions(context:OperatorContext,operator:Operator,id:string,input:QuestionSetInput,questionVersion:number,requestId:string){
  const pilot=await readPilot(context,id);editable(pilot);
  if(pilot.question_set_version!==questionVersion)throw new ApiError(412,"STALE_RESOURCE","Refresh the current question set before saving a revision.");
  if(pilot.status==="active"&&!input.agreement)throw new ApiError(409,"AGREED_QUESTIONS_REQUIRED","An active pilot requires a fresh customer-agreed 25-question revision.");
  const previous=(await context.db.prepare(`SELECT DISTINCT question_id,text FROM cm_question_items WHERE pilot_id=? AND question_id IN (${input.questions.map(()=>"?").join(",")})`)
    .bind(id,...input.questions.map(q=>q.questionId)).all<{question_id:string;text:string}>()).results;
  const newText=new Map(input.questions.map(q=>[q.questionId,q.text]));
  if(previous.some(q=>newText.get(q.question_id)!==q.text))throw new ApiError(422,"QUESTION_ID_REUSED","Changed question wording needs a new question ID; historical question meanings must remain stable.");
  const now=context.now?.()??Date.now();
  if(input.agreement&&Date.parse(input.agreement.agreedAt)>now)throw new ApiError(422,"INVALID_AGREEMENT","Agreement time cannot be in the future.");
  const setId=opaqueId(),revision=questionVersion+1;
  const statements:D1PreparedStatement[]=[
    context.db.prepare(`UPDATE cm_pilots AS p SET question_set_version=question_set_version+1,version=version+1,updated_at=?
      WHERE id=? AND question_set_version=? AND version=? AND status IN ('draft','active') AND ${activeOperator} AND ${pilotErasureClear} AND (${pilotDeadlineSql})>?`)
      .bind(now,id,questionVersion,pilot.version,operator.id,operator.version,now),guard(context,operator,requestId,"question_set",setId,id,now),
    context.db.prepare(`INSERT INTO cm_question_set_revisions (id,pilot_id,revision,agreement_status,agreed_by,agreed_at,agreement_reference,created_at,created_by_operator_id)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(setId,id,revision,input.agreement?"agreed":"draft",input.agreement?.agreedBy??null,input.agreement?Date.parse(input.agreement.agreedAt):null,input.agreement?.agreementReference??null,now,operator.id),
    ...input.questions.map((q,i)=>context.db.prepare("INSERT INTO cm_question_items (pilot_id,question_set_id,question_id,position,text,intent,language,market,research_notes) VALUES (?,?,?,?,?,?,?,?,?)").bind(id,setId,q.questionId,i+1,q.text,q.intent,q.language,q.market,q.researchNotes)),
    context.db.prepare(`UPDATE cm_pilots SET current_question_set_id=? WHERE id=? AND question_set_version=?
      AND (SELECT count(*) FROM cm_question_items WHERE pilot_id=? AND question_set_id=?) = ?
      AND (? = 'draft' OR (SELECT count(*) FROM cm_question_items WHERE pilot_id=? AND question_set_id=?) = 25)`)
      .bind(setId,id,revision,id,setId,input.questions.length,input.agreement?"agreed":"draft",id,setId),guard(context,operator,requestId,"question_set",setId,id,now),
  ];
  await commit(context,statements);
  return {id:setId,pilotId:id,revision,version:revision,agreementStatus:input.agreement?"agreed":"draft",questions:input.questions};
}
