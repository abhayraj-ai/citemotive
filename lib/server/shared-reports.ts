import { ApiError,apiResponse,boundedJson,digest,errorResponse,opaqueId,sha256 } from "./http.ts";
import type { Database } from "./operator-auth.ts";
import { pilotRetentionEnd,reportErasureClear,reportUnavailable } from "./report-access.ts";

export type SharedReportContext={db:Database;origin:string;secret:string;networkIdentity:string;now?:()=>number};
const HOUR=3600000,DAY=86400000,COOKIE="__Secure-cm-report";
const secretPattern=/^[a-f0-9]{64}$/;
type Access={pilot_id:string;report_id:string;share_id:string;share_expires_at:number;closed_at:number|null;public_projection_json:string;session_id:string|null;session_expires_at:number|null;expiresAt:number};

async function quota(context:SharedReportContext,rule:string,subject:string,size:number,limit:number){
  const now=context.now?.()??Date.now(),start=Math.floor(now/size)*size;
  const hash=await digest(context.secret,JSON.stringify(["quota",rule,start,subject]));
  const accepted=await context.db.prepare(`INSERT INTO cm_rate_limit_buckets (rule,subject_digest,window_start,window_end,count,expires_at)
    VALUES (?,?,?,?,1,?) ON CONFLICT(rule,subject_digest,window_start) DO UPDATE SET count=count+1 WHERE count<? RETURNING count`)
    .bind(rule,hash,start,start+size,start+size+DAY,limit).first();
  if(!accepted)throw new ApiError(429,"RATE_LIMITED","Report access limit reached. Try again later.",{retryable:true,retryAfter:Math.max(1,Math.ceil((start+size-now)/1000))});
}
function bearer(request:Request){
  const match=request.headers.get("authorization")?.match(/^Bearer ([a-f0-9]{64})$/i);
  // Tokens are generated in lower-case hex; do not normalize arbitrary secrets.
  return match&&secretPattern.test(match[1])?match[1]:null;
}
function cookieSecret(request:Request){
  const values=(request.headers.get("cookie")??"").split(";").map(v=>v.trim()).filter(v=>v.split("=",1)[0]===COOKIE);
  if(values.length!==1)return null;
  const value=values[0].slice(COOKIE.length+1);return secretPattern.test(value)?value:null;
}
function cookie(reportId:string,secret:string,lifetime:number){
  return `${COOKIE}=${secret}; Path=/api/v1/shared-reports/${reportId}; Max-Age=${Math.max(0,Math.floor(lifetime/1000))}; Secure; HttpOnly; SameSite=Strict`;
}
function sameOrigin(request:Request,context:SharedReportContext){
  if(request.headers.get("origin")!==context.origin)throw new ApiError(403,"ORIGIN_REJECTED","Use the original Citemotive report page.");
}
async function access(context:SharedReportContext,reportId:string,secret:string|null,kind:"bearer"|"cookie"):Promise<Access>{
  if(!secret)throw reportUnavailable();
  const now=context.now?.()??Date.now(),hash=await sha256(secret);
  const sessionJoin=kind==="cookie"?"JOIN cm_report_sessions a ON a.share_id=s.id AND a.report_id=r.id AND a.pilot_id=p.id":"";
  const credential=kind==="cookie"?"a.session_hash=? AND a.revoked_at IS NULL AND a.expires_at>?":"s.token_hash=?";
  const row=await context.db.prepare(`SELECT p.id AS pilot_id,r.id AS report_id,s.id AS share_id,s.expires_at AS share_expires_at,p.closed_at,r.public_projection_json,
    ${kind==="cookie"?"a.id AS session_id,a.expires_at AS session_expires_at":"NULL AS session_id,NULL AS session_expires_at"}
    FROM cm_report_snapshots r JOIN cm_pilots p ON p.id=r.pilot_id JOIN cm_report_shares s ON s.report_id=r.id AND s.pilot_id=p.id ${sessionJoin}
    WHERE r.id=? AND s.revoked_at IS NULL AND s.expires_at>? AND ${credential} AND ${reportErasureClear}`)
    .bind(reportId,now,hash,...(kind==="cookie"?[now]:[])).first<Omit<Access,"expiresAt">>();
  if(!row)throw reportUnavailable();
  const expiresAt=Math.min(row.share_expires_at,row.session_expires_at??Infinity,pilotRetentionEnd(row.closed_at)??Infinity);
  if(expiresAt<=(context.now?.()??Date.now()))throw reportUnavailable();return {...row,expiresAt};
}
function csrf(context:SharedReportContext,row:Pick<Access,"session_id"|"report_id"|"share_id"|"session_expires_at">){
  return digest(context.secret,JSON.stringify(["report-session-csrf",context.origin,row.session_id,row.report_id,row.share_id,row.session_expires_at]));
}

export async function handleSharedReport(request:Request,path:string[],context:SharedReportContext){
  const requestId=opaqueId(),reportId=path[0];
  try{
    if(context.secret.length<32||!context.networkIdentity)throw new ApiError(503,"REPORT_ACCESS_UNAVAILABLE","Report access is not configured.");
    if(!reportId||!/^[a-f0-9]{32}$/.test(reportId))throw reportUnavailable();
    if(new URL(request.url).search)throw new ApiError(400,"UNSUPPORTED_QUERY","Report credentials must not be placed in a query string.");
    if(request.headers.has("origin")&&request.headers.get("origin")!==context.origin)throw new ApiError(403,"ORIGIN_REJECTED","Use the original Citemotive report page.");
    if(path.length===1&&request.method==="GET"){
      await quota(context,"report_network_minute",context.networkIdentity,60000,60);
      const kind=request.headers.has("authorization")?"bearer":"cookie";
      const row=await access(context,reportId,kind==="bearer"?bearer(request):cookieSecret(request),kind);
      return apiResponse({data:JSON.parse(row.public_projection_json),...(kind==="cookie"?{meta:{access:{expiresAt:new Date(row.expiresAt).toISOString(),csrfToken:await csrf(context,row)}}}:{}),requestId});
    }
    if(path.length===2&&path[1]==="session"&&request.method==="POST"){
      sameOrigin(request,context);
      await quota(context,"report_exchange_network_hour",context.networkIdentity,HOUR,10);
      await quota(context,"report_exchange_global_day","global",DAY,1000);
      const body=await boundedJson(request,context.origin);
      if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).length)throw new ApiError(422,"VALIDATION_ERROR","Send an empty JSON object.");
      const parent=await access(context,reportId,bearer(request),"bearer");
      await quota(context,"report_exchange_share_hour",parent.share_id,HOUR,30);
      const sessionId=opaqueId(),secret=opaqueId(32),hash=await sha256(secret),now=context.now?.()??Date.now();
      const expiresAt=Math.min(now+DAY,parent.expiresAt);if(expiresAt<=now)throw reportUnavailable();
      // Single conditional insert rechecks authoritative parent state at commit.
      // Closure changes require reopening the link rather than guessing retention.
      const inserted=await context.db.prepare(`INSERT INTO cm_report_sessions (id,pilot_id,report_id,share_id,session_hash,created_at,expires_at)
        SELECT ?,p.id,r.id,s.id,?,?,? FROM cm_report_shares s JOIN cm_report_snapshots r ON r.id=s.report_id AND r.pilot_id=s.pilot_id JOIN cm_pilots p ON p.id=r.pilot_id
        WHERE s.id=? AND r.id=? AND s.revoked_at IS NULL AND s.expires_at>? AND p.closed_at IS ? AND ${reportErasureClear} RETURNING id`)
        .bind(sessionId,hash,now,expiresAt,parent.share_id,reportId,now,parent.closed_at).first();
      if(!inserted)throw reportUnavailable();
      return apiResponse({data:{expiresAt:new Date(expiresAt).toISOString(),csrfToken:await csrf(context,{session_id:sessionId,report_id:reportId,share_id:parent.share_id,session_expires_at:expiresAt})},requestId},201,
        {"set-cookie":cookie(reportId,secret,expiresAt-(context.now?.()??Date.now()))});
    }
    if(path.length===2&&path[1]==="session"&&request.method==="DELETE"){
      sameOrigin(request,context);await quota(context,"report_network_minute",context.networkIdentity,60000,60);
      let row:Access;
      try{row=await access(context,reportId,cookieSecret(request),"cookie");}
      catch(error){if(!(error instanceof ApiError)||error.code!=="REPORT_NOT_AVAILABLE")throw error;return new Response(null,{status:204,headers:{"cache-control":"no-store","set-cookie":cookie(reportId,"",0)}});}
      if(request.headers.get("x-csrf-token")!==await csrf(context,row))throw new ApiError(403,"CSRF_REJECTED","Refresh this report before closing access.");
      // Revocation never extends authority; successful retries preserve the first timestamp.
      await context.db.prepare("UPDATE cm_report_sessions SET revoked_at=coalesce(revoked_at,?) WHERE id=? AND report_id=?")
        .bind(context.now?.()??Date.now(),row.session_id,reportId).run();
      return new Response(null,{status:204,headers:{"cache-control":"no-store","set-cookie":cookie(reportId,"",0)}});
    }
    throw reportUnavailable();
  }catch(error){
    if(!(error instanceof ApiError)&&request.method==="POST")return errorResponse(new ApiError(503,"SESSION_EXCHANGE_UNCERTAIN","Access could not be confirmed. Check this report using its cookie before exchanging the original link again."),requestId);
    return errorResponse(error,requestId);
  }
}
