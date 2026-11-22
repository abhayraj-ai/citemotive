import { ApiError, digest, opaqueId } from "./http.ts";

export type Database=Pick<D1Database,"prepare"|"batch">;
export type VerifiedIdentity={issuer:string;subject:string};
export type OperatorContext={db:Database;identity:VerifiedIdentity|null;origin:string;secret:string;reportSharingReady?:boolean;now?:()=>number};
export type Operator={id:string;display_name:string;version:number};

export async function requireOperator(context:OperatorContext):Promise<Operator>{
  if(!context.identity)throw new ApiError(401,"AUTHENTICATION_REQUIRED","Sign in to access the operator workspace.");
  if(context.secret.length<32)throw new ApiError(503,"OPERATOR_UNAVAILABLE","The operator workspace is not ready.");
  const operator=await context.db.prepare("SELECT id,display_name,version FROM cm_operators WHERE identity_issuer=? AND identity_subject=? AND active=1")
    .bind(context.identity.issuer,context.identity.subject).first<Operator>();
  if(!operator)throw new ApiError(403,"OPERATOR_REQUIRED","This identity is not an active Citemotive operator.");
  return operator;
}

export async function operatorCsrf(context:OperatorContext,operator:Operator,epoch=Math.floor((context.now?.()??Date.now())/3600000)){
  return `${epoch}.${await digest(context.secret,JSON.stringify(["operator-csrf",context.origin,context.identity?.issuer,context.identity?.subject,operator.id,operator.version,epoch]))}`;
}
export async function authorizeMutation(request:Request,context:OperatorContext,operator:Operator){
  if(request.headers.get("origin")!==context.origin)throw new ApiError(403,"ORIGIN_REJECTED","Submit changes from the Citemotive workspace.");
  const token=request.headers.get("x-csrf-token")??"";
  const epoch=Number(token.split(".")[0]);const current=Math.floor((context.now?.()??Date.now())/3600000);
  if(!Number.isSafeInteger(epoch)||epoch<current-1||epoch>current||token!==await operatorCsrf(context,operator,epoch))throw new ApiError(403,"CSRF_REJECTED","Refresh the workspace before submitting this change.");
}
export async function consumeOperatorQuota(context:OperatorContext,operator:Operator){
  const now=context.now?.()??Date.now(),start=Math.floor(now/60000)*60000;
  const subject=await digest(context.secret,JSON.stringify(["operator-rate",operator.id,start]));
  const row=await context.db.prepare(`INSERT INTO cm_rate_limit_buckets (rule,subject_digest,window_start,window_end,count,expires_at)
    VALUES ('operator_minute',?,?,?,1,?) ON CONFLICT(rule,subject_digest,window_start) DO UPDATE SET count=count+1 WHERE count<120 RETURNING count`)
    .bind(subject,start,start+60000,start+60000+86400000).first();
  if(!row)throw new ApiError(429,"RATE_LIMITED","Operator request limit reached.",{retryable:true,retryAfter:Math.max(1,Math.ceil((start+60000-now)/1000))});
}

export function expectedVersion(request:Request,prefix="v"){
  const header=request.headers.get("if-match");
  if(!header)throw new ApiError(428,"PRECONDITION_REQUIRED","Read the current resource and submit its ETag in If-Match.");
  const match=header.match(new RegExp(`^"${prefix}([1-9][0-9]*|0)"$`));
  if(!match||!Number.isSafeInteger(Number(match[1])))throw new ApiError(400,"INVALID_PRECONDITION","Use the exact resource ETag.");
  return Number(match[1]);
}
export function guard(context:OperatorContext,operator:Operator,requestId:string,resourceType:string,resourceId:string,pilotId:string|null,now:number,expression="changes() = 1"){
  // expression is a server-owned SQL literal; never request content.
  return context.db.prepare(`INSERT INTO cm_activity_events (id,operator_id,action,resource_type,resource_id,pilot_id,occurred_at,request_id,metadata_json)
    VALUES (?,?,'mutation_assertion',?,?,?,?,?,json_object('guardPassed',CASE WHEN ${expression} THEN 1 ELSE 0 END))`)
    .bind(opaqueId(),operator.id,resourceType,resourceId,pilotId,now,requestId);
}
