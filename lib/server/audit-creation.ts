import { z } from "zod";
import { websiteOrigin } from "../inquiry-contract.ts";
import { auditCheckCatalog,publicAuditSchema,type AuditCheckCode,type PublicAudit } from "../public-audit-contract.ts";
import { ApiError,apiResponse,boundedJson,digest,errorResponse,opaqueId } from "./http.ts";
import { reserveOperation,type InquiryLease } from "./inquiries.ts";
import { projectPublicAudit,readPublicAudit } from "./public-audits.ts";
import type { Database } from "./operator-auth.ts";
import { recoverAuditExecution, type AuditExecutionRecoveryContext } from "./audit-execution-recovery.ts";
import { collectedAuditRow, type AuditRow } from "./collected-audit-storage.ts";

// No production adapter imports this service. Real execution is accepted only
// through an explicitly configured local client, never the exploratory fetcher.
type AuditCreationBase={
  db:Database;origin:string;networkIdentity:string;secret:string;
  now?:()=>number;
};
type SyntheticAuditContext=AuditCreationBase & {
  environment:"isolated-synthetic";
  scanner:{kind:"synthetic-fixtures";run:(origin:string,signal:AbortSignal)=>Promise<string>};
  monotonicNow?:()=>number;maxScanMs?:number;
};
export type AuditCreationContext=SyntheticAuditContext | (AuditCreationBase & {
  environment:"isolated-local";executionClient:AuditExecutionRecoveryContext["client"];
});
export const auditInputSchema=z.object({websiteUrl:z.string().trim().max(2048).refine(value=>websiteOrigin(value)!==null,"Use a public HTTPS homepage, without a path, port, query or fragment.").transform(value=>websiteOrigin(value)!)}).strict();
const codes=Object.keys(auditCheckCatalog) as [AuditCheckCode,...AuditCheckCode[]];
const resultSchema=z.object({findings:z.array(z.object({id:z.enum(codes),status:z.enum(["pass","review","unknown"])}).strict()).min(1).max(codes.length)}).strict();
const receiptSchema=z.object({data:publicAuditSchema,requestId:z.string().regex(/^[a-f0-9]{32}$/)}).strict();
const SCOPE="POST:/api/v1/audits",HOUR=3600000,DAY=86400000;
type Receipt={data:PublicAudit;requestId:string};

async function quota(c:AuditCreationContext,origin:string,now:number){
  const rules=[{name:"audit_network_hour",size:HOUR,limit:5,subject:c.networkIdentity},{name:"audit_origin_hour",size:HOUR,limit:2,subject:origin},{name:"audit_global_day",size:DAY,limit:100,subject:"global"}];
  for(const rule of rules){
    const start=Math.floor(now/rule.size)*rule.size,subject=await digest(c.secret,JSON.stringify(["quota",rule.name,start,rule.subject]));
    const allowed=await c.db.prepare(`INSERT INTO cm_rate_limit_buckets (rule,subject_digest,window_start,window_end,count,expires_at) VALUES (?,?,?,?,1,?)
      ON CONFLICT(rule,subject_digest,window_start) DO UPDATE SET count=count+1 WHERE count<? RETURNING count`)
      .bind(rule.name,subject,start,start+rule.size,start+rule.size+DAY,rule.limit).first();
    if(!allowed)throw new ApiError(429,"RATE_LIMITED","The audit allowance has been reached. Retry after the indicated wait.",{retryable:true,retryAfter:Math.max(1,Math.ceil((start+rule.size-now)/1000))});
  }
}

async function collect(c:SyntheticAuditContext,origin:string,requestSignal:AbortSignal){
  const limit=c.maxScanMs??20000,monotonic=c.monotonicNow??(()=>performance.now()),started=monotonic();
  if(!Number.isFinite(started))throw new ApiError(503,"AUDIT_UNAVAILABLE","The audit clock is unavailable.");
  const abort=new AbortController(),signal=AbortSignal.any([abort.signal,requestSignal]);
  let timedOut=false,timer:ReturnType<typeof setTimeout>|undefined;
  const timeout=()=>new ApiError(504,"AUDIT_TIMEOUT","The audit could not finish within its time limit. Retry with the same request key.",{retryable:true});
  const checkDeadline=()=>{const elapsed=monotonic()-started;if(!Number.isFinite(elapsed)||elapsed<0)throw new ApiError(503,"AUDIT_UNAVAILABLE","The audit clock is unavailable.");if(elapsed>=limit)throw timeout();signal.throwIfAborted();};
  try{
    const stopped=new Promise<never>((_,reject)=>{
      signal.addEventListener("abort",()=>reject(timedOut?timeout():new ApiError(503,"AUDIT_UNAVAILABLE","The audit was interrupted. Retry with the same request key.",{retryable:true})),{once:true});
      timer=setTimeout(()=>{timedOut=true;abort.abort();},limit);
    });
    signal.throwIfAborted();
    const raw=await Promise.race([c.scanner.run(origin,signal),stopped]);
    checkDeadline();
    if(typeof raw!=="string"||new TextEncoder().encode(raw).byteLength>65536)throw new ApiError(503,"AUDIT_UNAVAILABLE","The scanner returned an unsupported result.");
    const parsed=resultSchema.safeParse(JSON.parse(raw));
    if(!parsed.success||new Set(parsed.data.findings.map(f=>f.id)).size!==parsed.data.findings.length)throw new ApiError(503,"AUDIT_UNAVAILABLE","The scanner returned an unsupported result.");
    if(!parsed.data.findings.some(f=>f.status!=="unknown"))throw new ApiError(503,"AUDIT_UNAVAILABLE","No useful technical checks could be completed.",{retryable:true});
    const results=codes.map(id=>({id,status:parsed.data.findings.find(f=>f.id===id)?.status??"unknown"}));
    checkDeadline();return results;
  }finally{if(timer!==undefined)clearTimeout(timer);abort.abort();}
}

function assertion(db:Database,id:string,requestId:string,now:number){
  return db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'mutation_assertion','audit',?,?,?,json_object('guardPassed',CASE WHEN changes()=1 THEN 1 ELSE 0 END))").bind(id,opaqueId(),now,requestId);
}

export async function handleAuditCreation(request:Request,c:AuditCreationContext):Promise<Response>{
  const requestId=opaqueId();let lease:InquiryLease|undefined;
  const clock=c.now??Date.now;
  const now=()=>{const value=clock();if(!Number.isSafeInteger(value)||value<0)throw new ApiError(503,"AUDIT_UNAVAILABLE","The audit clock is unavailable.");return value;};
  try{
    const configured=c.environment==="isolated-synthetic"?c.scanner?.kind==="synthetic-fixtures"&&Number.isInteger(c.maxScanMs??20000)&&(c.maxScanMs??20000)>=1&&(c.maxScanMs??20000)<=20000:
      c.environment==="isolated-local"&&typeof c.executionClient?.prepare==="function"&&typeof c.executionClient?.execute==="function";
    if(!configured||c.secret.length<32||!c.networkIdentity)
      throw new ApiError(503,"AUDIT_UNAVAILABLE","Only isolated local audit creation is configured.");
    if(request.method!=="POST")throw new ApiError(405,"METHOD_NOT_ALLOWED","Use POST to create an audit.");
    if(new URL(request.url).search)throw new ApiError(400,"INVALID_QUERY","Audit creation does not accept query parameters.");
    const parsed=auditInputSchema.safeParse(await boundedJson(request,c.origin));
    if(!parsed.success)throw new ApiError(422,"VALIDATION_ERROR","Check the website homepage.",{fieldErrors:parsed.error.issues.map(issue=>({field:issue.path.join("."),message:issue.message}))});
    const key=request.headers.get("idempotency-key");
    if(!key||!/^[a-zA-Z0-9_-]{32,128}$/.test(key))throw new ApiError(400,"IDEMPOTENCY_KEY_REQUIRED","Use a random request key with at least 32 characters.");
    await quota(c,parsed.data.websiteUrl,now());
    const keyHash=await digest(c.secret,JSON.stringify(["key",SCOPE,key])),fingerprint=await digest(c.secret,JSON.stringify(["body",SCOPE,parsed.data]));
    const reservation=await reserveOperation<Receipt>(c.db,keyHash,fingerprint,now(),SCOPE);
    if("replay" in reservation){
      const receipt=receiptSchema.parse(reservation.replay);
      // A replay must not resurrect an erased/expired/missing resource.
      await readPublicAudit(c.db,receipt.data.id,now());
      return apiResponse(receipt,reservation.status);
    }
    lease=reservation.lease;
    let row:AuditRow,checkpoint:string|null=null;
    if(c.environment==="isolated-local"){
      const execution=await recoverAuditExecution({environment:"isolated-local",db:c.db,client:c.executionClient,now},lease,parsed.data.websiteUrl,request.signal);
      checkpoint=execution.checkpoint;row=collectedAuditRow(execution.auditId,execution.result);
    }else{
      const results=await collect(c,parsed.data.websiteUrl,request.signal),checkedAt=now(),id=opaqueId();
      const findings=results.map(f=>({id:f.id,label:auditCheckCatalog[f.id][0],category:["schema","canonical"].includes(f.id)?"Structure":["oai-searchbot","googlebot","indexing","sitemap"].includes(f.id)?"Access":"Content",status:f.status,evidence:f.status==="unknown"?"Not verified in the synthetic fixture.":"Computed from a synthetic fixture; no website was contacted.",action:auditCheckCatalog[f.id][1]}));
      row={id,website_origin:parsed.data.websiteUrl,status:results.some(f=>f.status==="unknown")?"partial":"complete",checked_at:checkedAt,check_version:"synthetic-technical-v1",findings_json:JSON.stringify(findings),limitations_json:JSON.stringify(["Synthetic fixture only. No website or AI service was contacted; this is not a customer result."]),expires_at:checkedAt+90*DAY};
    }
    const id=row.id,receipt:Receipt={data:projectPublicAudit(row,now()),requestId};
    const commitAt=now(),assertions=[opaqueId(),opaqueId()];
    await c.db.batch([
      c.db.prepare(`INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at)
        SELECT ?,?,?,?,?,?,?,? WHERE EXISTS (SELECT 1 FROM cm_idempotency_records WHERE id=? AND scope=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?
        AND (? IS NULL OR (resource_type='audit' AND resource_id=? AND response_status IS NULL AND response_json=?)))
        AND NOT EXISTS (SELECT 1 FROM cm_deletion_records WHERE scope_type='audit' AND scope_id=? AND authorized_by IS NOT NULL AND state!='requested')`)
        .bind(row.id,row.website_origin,row.status,row.checked_at,row.check_version,row.findings_json,row.limitations_json,row.expires_at,lease.id,SCOPE,lease.generation,commitAt,commitAt,checkpoint,id,checkpoint,id),
      assertion(c.db,assertions[0],requestId,commitAt),
      c.db.prepare("INSERT INTO cm_activity_events (id,action,resource_type,resource_id,occurred_at,request_id,metadata_json) VALUES (?,'audit_created','audit',?,?,?,?)").bind(opaqueId(),id,commitAt,requestId,JSON.stringify({status:row.status,findings:receipt.data.findings.length})),
      c.db.prepare("UPDATE cm_idempotency_records SET state='completed',resource_type='audit',resource_id=?,response_status=201,response_json=? WHERE id=? AND scope=? AND lease_generation=? AND state='reserved' AND lease_until>? AND expires_at>?").bind(id,JSON.stringify(receipt),lease.id,SCOPE,lease.generation,commitAt,commitAt),
      assertion(c.db,assertions[1],requestId,commitAt),
      c.db.prepare("DELETE FROM cm_activity_events WHERE id IN (?,?)").bind(...assertions),
    ]);
    return apiResponse(receipt,201);
  }catch(error){
    if(lease){try{await c.db.prepare("UPDATE cm_idempotency_records SET state='retryable' WHERE id=? AND scope=? AND lease_generation=? AND state='reserved'").bind(lease.id,SCOPE,lease.generation).run();}catch{/* An uncertain commit must keep its persisted receipt or bounded lease. */}}
    return errorResponse(error,requestId);
  }
}
