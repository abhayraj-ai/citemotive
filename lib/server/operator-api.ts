import { z } from "zod";
import { inquiryUpdateSchema,pilotCreateSchema,pilotUpdateSchema,questionSetSchema,opaqueIdSchema } from "../operator-contract.ts";
import { ApiError,apiResponse,boundedJson,errorResponse,opaqueId } from "./http.ts";
import { requireOperator,operatorCsrf,authorizeMutation,consumeOperatorQuota,expectedVersion,type OperatorContext } from "./operator-auth.ts";
import { createPilot,updateInquiry,readPilot,projectPilot,updatePilot,saveQuestions } from "./pilots.ts";
import type { PilotRow } from "./pilots.ts";
import { observationSchema,outcomeSchema,improvementSchema,improvementActionSchema } from "../evidence-contract.ts";
import { createObservation,createOutcome,createImprovement,changeImprovement } from "./evidence.ts";
import { readObservations,readOutcomes,readImprovements } from "./evidence-read.ts";
import { reportSchema,shareSchema } from "../report-contract.ts";
import { issueReportShare,revokeReportShare } from "./report-shares.ts";
import { createReport,readReport } from "./reports.ts";
import { reportableAudit } from "./report-sources.ts";
import { requireRetainedPilot,reportErasureClear } from "./report-access.ts";
import { requireRetainedInquiry,inquiryErasureClear,inquiryDeadlineSql,pilotErasureClear,pilotDeadlineSql } from "./retention-policy.ts";

type Cursor={at:number;id:string;kind:string;filter:string};
function listOptions(request:Request,kind:string,statuses:readonly string[]=[]){
  const params=new URL(request.url).searchParams;
  for(const key of params.keys())if(!["cursor","limit",...(statuses.length?["status"]:[])].includes(key)||params.getAll(key).length!==1)throw new ApiError(422,"INVALID_FILTER","Unsupported or duplicate list parameter.");
  const rawLimit=params.get("limit")??"20";
  if(!/^[0-9]+$/.test(rawLimit)||Number(rawLimit)<1||Number(rawLimit)>50)throw new ApiError(422,"INVALID_LIMIT","Limit must be between 1 and 50.");
  const filter=params.get("status")??"";
  if(filter&&!statuses.includes(filter))throw new ApiError(422,"INVALID_FILTER","Unsupported status filter.");
  let cursor:Cursor|null=null;
  if(params.has("cursor")){
    try{
      const raw=params.get("cursor")!;if(raw.length>512||!/^[a-zA-Z0-9_-]+$/.test(raw))throw new Error();
      cursor=z.object({at:z.number().int().nonnegative(),id:opaqueIdSchema,kind:z.literal(kind),filter:z.literal(filter)}).strict().parse(JSON.parse(atob(raw.replaceAll("-","+").replaceAll("_","/"))));
    }catch{throw new ApiError(422,"INVALID_CURSOR","Use the cursor returned for this list and filter.");}
  }
  return {limit:Number(rawLimit),filter,cursor,kind};
}
function cursorFor(row:{id:string;created_at:number},kind:string,filter:string){return btoa(JSON.stringify({at:row.created_at,id:row.id,kind,filter})).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");}
async function body<T>(request:Request,context:OperatorContext,schema:z.ZodType<T>){
  const parsed=schema.safeParse(await boundedJson(request,context.origin,131072));
  if(!parsed.success)throw new ApiError(422,"VALIDATION_ERROR","Check the submitted fields.",{fieldErrors:parsed.error.issues.map(i=>({field:i.path.join("."),message:i.code==="custom"?i.message:"Invalid or unexpected value."}))});
  return parsed.data;
}
function validId(id:string|undefined){if(!id||!opaqueIdSchema.safeParse(id).success)throw new ApiError(404,"NOT_FOUND","Resource unavailable.");return id;}

export async function handleOperator(request:Request,path:string[],context:OperatorContext){
  const requestId=opaqueId();
  try{
    const operator=await requireOperator(context);
    await consumeOperatorQuota(context,operator);
    const method=request.method;
    if(method!=="GET")await authorizeMutation(request,context,operator);
    if(method==="GET"&&path.join("/")==="me")return apiResponse({data:{id:operator.id,displayName:operator.display_name,version:operator.version,capabilities:["inquiry_review","pilot_setup","question_revisions","delivery_evidence","report_snapshots"],csrfToken:await operatorCsrf(context,operator)},requestId});

    if(path.length===1&&path[0]==="inquiries"&&method==="GET"){
      const opts=listOptions(request,"inquiries",["new","qualified","not_fit","converted"]);
      const rows=(await context.db.prepare(`SELECT id,name,website_origin,status,version,created_at FROM cm_inquiries i
        WHERE ${inquiryErasureClear} AND ${inquiryDeadlineSql}>? AND (?='' OR status=?) AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?`)
        .bind(context.now?.()??Date.now(),opts.filter,opts.filter,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1)
        .all<{id:string;name:string;website_origin:string;status:string;version:number;created_at:number}>()).results;
      const items=rows.slice(0,opts.limit);
      return apiResponse({data:items.map(r=>({id:r.id,name:r.name,websiteUrl:r.website_origin,status:r.status,version:r.version,createdAt:new Date(r.created_at).toISOString()})),page:{nextCursor:rows.length>opts.limit?cursorFor(items.at(-1)!,opts.kind,opts.filter):null},requestId});
    }
    if(path.length===2&&path[0]==="inquiries"){
      const id=validId(path[1]);
      if(method==="PATCH"){
        const version=expectedVersion(request);const input=await body(request,context,inquiryUpdateSchema);
        const result=await updateInquiry(context,operator,id,input,version,requestId);
        return apiResponse({data:result,requestId},200,{etag:`"v${result.version}"`});
      }
      if(method==="GET"){
        await requireRetainedInquiry(context.db,id,context.now?.()??Date.now());
        const row=await context.db.prepare("SELECT id,name,email,website_origin,challenge,consent_version_id,consent_accepted_at,status,version,created_at FROM cm_inquiries WHERE id=?").bind(id).first<{id:string;name:string;email:string;website_origin:string;challenge:string;consent_version_id:string;consent_accepted_at:number;status:string;version:number;created_at:number}>();
        if(!row)throw new ApiError(404,"NOT_FOUND","Inquiry unavailable.");
        const notes=(await context.db.prepare("SELECT id,note,created_at,created_by_operator_id,supersedes_note_id FROM cm_inquiry_notes WHERE inquiry_id=? ORDER BY created_at DESC,id DESC LIMIT 50").bind(id).all()).results;
        return apiResponse({data:{id:row.id,name:row.name,email:row.email,websiteUrl:row.website_origin,challenge:row.challenge,consent:{textVersion:row.consent_version_id,acceptedAt:new Date(row.consent_accepted_at).toISOString()},status:row.status,version:row.version,createdAt:new Date(row.created_at).toISOString(),notes},requestId},200,{etag:`"v${row.version}"`});
      }
    }
    if(path.length===1&&path[0]==="pilots"){
      if(method==="POST"){
        const input=await body(request,context,pilotCreateSchema),key=request.headers.get("idempotency-key");
        if(!key||!/^[a-zA-Z0-9_-]{32,128}$/.test(key))throw new ApiError(400,"IDEMPOTENCY_KEY_REQUIRED","Use a random request key with at least 32 characters.");
        const result=await createPilot(context,operator,input,key,requestId);
        return apiResponse(result.body,result.status,{etag:`"v${result.body.data.version}"`});
      }
      if(method==="GET"){
        const opts=listOptions(request,"pilots",["draft","active","completed","cancelled"]);
        const rows=(await context.db.prepare(`SELECT p.* FROM cm_pilots p WHERE ${pilotErasureClear} AND (${pilotDeadlineSql})>? AND (?='' OR status=?) AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?`)
          .bind(context.now?.()??Date.now(),opts.filter,opts.filter,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<PilotRow>()).results;
        const items=rows.slice(0,opts.limit);
        return apiResponse({data:items.map(projectPilot),page:{nextCursor:rows.length>opts.limit?cursorFor(items.at(-1)!,opts.kind,opts.filter):null},requestId});
      }
    }
    if(path[0]==="pilots"&&path.length>=2){
      const id=validId(path[1]);
      if(path[2]==="reports"&&path[4]==="shares"){
        const reportId=validId(path[3]);
        if(path.length===5&&method==="POST")return apiResponse({data:await issueReportShare(context,operator,id,reportId,await body(request,context,shareSchema),requestId),requestId},201);
        if(path.length===5&&method==="GET"){
          await readReport(context,id,reportId);const opts=listOptions(request,`shares:${id}:${reportId}`);
          const rows=(await context.db.prepare(`SELECT id,report_id,created_at,expires_at,revoked_at FROM cm_report_shares
            WHERE pilot_id=? AND report_id=? AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?`)
            .bind(id,reportId,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1)
            .all<{id:string;report_id:string;created_at:number;expires_at:number;revoked_at:number|null}>()).results;
          const items=rows.slice(0,opts.limit);return apiResponse({data:items.map(s=>({shareId:s.id,reportId:s.report_id,createdAt:new Date(s.created_at).toISOString(),expiresAt:new Date(s.expires_at).toISOString(),revokedAt:s.revoked_at===null?null:new Date(s.revoked_at).toISOString()})),page:{nextCursor:rows.length>opts.limit?cursorFor(items.at(-1)!,opts.kind,opts.filter):null},requestId});
        }
        if(path.length===6&&method==="DELETE"){
          await revokeReportShare(context,operator,id,reportId,validId(path[5]),requestId);
          return new Response(null,{status:204,headers:{"cache-control":"no-store"}});
        }
      }
      if(path.length===3&&path[2]==="reports"){
        if(method==="POST"){
          const key=request.headers.get("idempotency-key");if(!key||!/^[a-zA-Z0-9_-]{32,128}$/.test(key))throw new ApiError(400,"IDEMPOTENCY_KEY_REQUIRED","Use a random request key with at least 32 characters.");
          const result=await createReport(context,operator,id,await body(request,context,reportSchema),key,requestId);
          return apiResponse(result.body,result.status,{etag:'"v1"'});
        }
        if(method==="GET"){
          const now=context.now?.()??Date.now();await requireRetainedPilot(context.db,id,now);const opts=listOptions(request,`reports:${id}`);
          const rows=(await context.db.prepare(`SELECT r.id,r.kind,r.period_start,r.period_end,r.created_at,r.content_digest,r.corrects_report_id,n.id AS corrected_by,
            (SELECT count(*) FROM cm_report_shares s WHERE s.report_id=r.id) AS share_count,
            (SELECT count(*) FROM cm_report_shares s WHERE s.report_id=r.id AND s.revoked_at IS NULL AND s.expires_at>?) AS active_share_count
            FROM cm_report_snapshots r JOIN cm_pilots p ON p.id=r.pilot_id LEFT JOIN cm_report_snapshots n ON n.corrects_report_id=r.id
            WHERE r.pilot_id=? AND ${reportErasureClear} AND (? IS NULL OR r.created_at<? OR (r.created_at=? AND r.id<?)) ORDER BY r.created_at DESC,r.id DESC LIMIT ?`)
            .bind(now,id,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1).all<{id:string;kind:string;period_start:number;period_end:number;created_at:number;content_digest:string;corrects_report_id:string|null;corrected_by:string|null;share_count:number;active_share_count:number}>()).results;
          const items=rows.slice(0,opts.limit);return apiResponse({data:items.map(r=>({id:r.id,kind:r.kind,periodStart:new Date(r.period_start).toISOString(),periodEnd:new Date(r.period_end).toISOString(),createdAt:new Date(r.created_at).toISOString(),snapshotVersion:1,contentDigest:r.content_digest,correctsReportId:r.corrects_report_id,correctedBy:r.corrected_by,shareCount:r.share_count,activeShareCount:r.active_share_count})),page:{nextCursor:rows.length>opts.limit?cursorFor(items.at(-1)!,opts.kind,opts.filter):null},requestId});
        }
      }
      if(path.length===4&&path[2]==="reports"&&method==="GET")return apiResponse({data:await readReport(context,id,validId(path[3])),requestId},200,{etag:'"v1"'});
      if(path.length===3&&["observations","outcomes","improvements"].includes(path[2])){
        if(method==="GET"){
          const result=path[2]==="observations"?await readObservations(request,context,id):path[2]==="outcomes"?await readOutcomes(request,context,id):await readImprovements(request,context,id);
          return apiResponse({...result,requestId});
        }
        if(method==="POST"){
          const key=request.headers.get("idempotency-key");if(!key||!/^[a-zA-Z0-9_-]{32,128}$/.test(key))throw new ApiError(400,"IDEMPOTENCY_KEY_REQUIRED","Use a random request key with at least 32 characters.");
          const result=path[2]==="observations"?await createObservation(context,operator,id,await body(request,context,observationSchema),key,requestId):path[2]==="outcomes"?await createOutcome(context,operator,id,await body(request,context,outcomeSchema),key,requestId):await createImprovement(context,operator,id,await body(request,context,improvementSchema),key,requestId);
          return apiResponse(result.body,result.status,result.body.data.version?{etag:`"v${result.body.data.version}"`}:{});
        }
      }
      if(path.length===4&&path[2]==="improvements"&&method==="PATCH"){
        const changeId=validId(path[3]),version=expectedVersion(request),input=await body(request,context,improvementActionSchema);
        const data=await changeImprovement(context,operator,id,changeId,input,version,requestId);
        return apiResponse({data,requestId},200,{etag:`"v${data.version}"`});
      }
      if(path.length===2&&method==="GET"){
        const pilot=await readPilot(context,id);
        const agreement=pilot.active_agreement_id?await context.db.prepare("SELECT id,revision,scope_reference,access_arrangement_reference,payment_arrangement_reference,agreed_start_date,confirmed_by,confirmed_at FROM cm_pilot_agreements WHERE id=? AND pilot_id=?").bind(pilot.active_agreement_id,id).first():null;
        return apiResponse({data:{...projectPilot(pilot),agreement,reportableAudit:await reportableAudit(context.db,pilot,context.now?.()??Date.now())},requestId},200,{etag:`"v${pilot.version}"`});
      }
      if(path.length===2&&method==="PATCH"){
        const version=expectedVersion(request),input=await body(request,context,pilotUpdateSchema);
        const pilot=await updatePilot(context,operator,id,input,version,requestId);
        return apiResponse({data:pilot,requestId},200,{etag:`"v${pilot.version}"`});
      }
      if(path.length===3&&path[2]==="question-set"&&method==="PUT"){
        let version:number;
        if(request.headers.get("if-none-match")==="*"&&!request.headers.has("if-match"))version=0;
        else {if(request.headers.has("if-none-match"))throw new ApiError(400,"INVALID_PRECONDITION","Use only the appropriate question-set precondition.");version=expectedVersion(request,"q");if(version===0)throw new ApiError(428,"PRECONDITION_REQUIRED","Use If-None-Match: * for the first question set.");}
        const result=await saveQuestions(context,operator,id,await body(request,context,questionSetSchema),version,requestId);
        return apiResponse({data:result,requestId},200,{etag:`"q${result.version}"`});
      }
      if(path.length===3&&path[2]==="question-sets"&&method==="GET"){
        const pilot=await readPilot(context,id),opts=listOptions(request,`questions:${id}`);
        const rows=(await context.db.prepare(`SELECT id,pilot_id,revision,agreement_status,agreed_by,agreed_at,agreement_reference,created_at FROM cm_question_set_revisions
          WHERE pilot_id=? AND (? IS NULL OR created_at<? OR (created_at=? AND id<?)) ORDER BY created_at DESC,id DESC LIMIT ?`)
          .bind(id,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.at??null,opts.cursor?.id??null,opts.limit+1)
          .all<{id:string;pilot_id:string;revision:number;agreement_status:string;agreed_by:string|null;agreed_at:number|null;agreement_reference:string|null;created_at:number}>()).results;
        const items=rows.slice(0,opts.limit);
        const questionRows=items.length?await context.db.batch<{question_id:string;text:string;intent:string;language:string;market:string;research_notes:string;position:number}>(items.map(set=>context.db.prepare("SELECT question_id,text,intent,language,market,research_notes,position FROM cm_question_items WHERE pilot_id=? AND question_set_id=? ORDER BY position").bind(id,set.id))):[];
        return apiResponse({data:items.map((set,i)=>({id:set.id,pilotId:id,revision:set.revision,agreementStatus:set.agreement_status,agreement:set.agreement_status==="agreed"?{agreedBy:set.agreed_by,agreedAt:new Date(set.agreed_at!).toISOString(),agreementReference:set.agreement_reference}:null,createdAt:new Date(set.created_at).toISOString(),questions:questionRows[i].results.map(q=>({questionId:q.question_id,text:q.text,intent:q.intent,language:q.language,market:q.market,researchNotes:q.research_notes,position:q.position}))})),page:{nextCursor:rows.length>opts.limit?cursorFor(items.at(-1)!,opts.kind,opts.filter):null},requestId},200,{etag:`"q${pilot.question_set_version}"`});
      }
    }
    throw new ApiError(404,"NOT_FOUND","Operator endpoint unavailable.");
  }catch(error){return errorResponse(error,requestId);}
}
