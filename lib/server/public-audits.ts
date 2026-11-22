import { z } from "zod";
import { auditCheckCatalog,publicAuditSchema,type AuditCheckCode,type PublicAudit } from "../public-audit-contract.ts";
import { websiteOrigin } from "../inquiry-contract.ts";
import { ApiError,apiResponse,errorResponse,opaqueId,digest } from "./http.ts";
import type { Database } from "./operator-auth.ts";
import { readCollectedFindings, type AuditRow } from "./collected-audit-storage.ts";

export type PublicAuditContext={db:Database;networkIdentity:string;secret:string;now?:()=>number};
const storedFinding=z.object({id:z.string().refine(id=>Object.hasOwn(auditCheckCatalog,id)),status:z.enum(["pass","review","unknown"])});
const notFound=()=>new ApiError(404,"AUDIT_NOT_AVAILABLE","This audit is unavailable. You can explore the demo or make a direct inquiry.");

export async function readPublicAudit(db:Database,id:string,now:number):Promise<PublicAudit>{
  if(!/^[a-f0-9]{32}$/.test(id))throw notFound();
  const row=await db.prepare(`SELECT a.id,a.website_origin,a.status,a.checked_at,a.check_version,a.findings_json,a.limitations_json,a.expires_at FROM cm_public_audits a
    WHERE a.id=? AND a.expires_at>? AND NOT EXISTS (SELECT 1 FROM cm_deletion_records d WHERE d.scope_type='audit' AND d.scope_id=a.id AND d.authorized_by IS NOT NULL AND d.state!='requested')`)
    .bind(id,now).first<AuditRow>();
  if(!row)throw notFound();
  return projectPublicAudit(row,now);
}

// Shared by saved reads and pre-commit creation validation. No I/O here.
export function projectPublicAudit(row:AuditRow,now:number):PublicAudit{
  try{
    if(!Number.isSafeInteger(now)||now<0||row.checked_at>now||row.expires_at<=row.checked_at||websiteOrigin(row.website_origin)!==row.website_origin||new TextEncoder().encode(row.findings_json+row.limitations_json).byteLength>131072)throw new Error("Invalid stored audit");
    const collected=row.check_version==="bounded-technical-v1";
    const collectedFindings=collected?readCollectedFindings(row):null;
    const findings=collectedFindings??z.array(storedFinding).min(1).max(50).parse(JSON.parse(row.findings_json));
    if(new Set(findings.map(f=>f.id)).size!==findings.length)throw new Error("Duplicate checks");
    const limitations=z.array(z.string().max(2000)).max(25).parse(JSON.parse(row.limitations_json));
    const checkedAt=new Date(row.checked_at).toISOString();
    const caveats=[...new Set(["This audit does not measure actual indexing, AI recommendations, or product reach.",collected?
      "This saved report keeps resource response metadata, not source bodies or full redirect trails. For an unfetched resource, the evidence URL is the intended target or homepage fallback, and its time is the audit completion time, not a verified response time.":
      "Evidence links identify the audited homepage. Per-resource URLs and HTTP statuses were not retained; no response status is inferred.",...limitations])];
    return publicAuditSchema.parse({id:row.id,websiteUrl:row.website_origin,status:findings.some(f=>f.status==="unknown")?"partial":row.status,checkedAt,expiresAt:new Date(row.expires_at).toISOString(),checkVersion:row.check_version,
      findings:findings.map(f=>{const code=f.id as AuditCheckCode;const source=collectedFindings?.find(item=>item.id===f.id)?.resourceEvidence;return {code,result:f.status,evidence:{url:source?.url??source?.requestedUrl??row.website_origin,httpStatus:source?.httpStatus??null,observedAt:source?.observedAt??checkedAt},explanation:f.status==="unknown"?"This check could not be verified in the saved audit.":`The saved ${auditCheckCatalog[code][0].toLowerCase()} check ${f.status==="pass"?"passed":"needs review"}.`,suggestedAction:auditCheckCatalog[code][1]};}),
      limitations:caveats.length<=25?caveats:[...caveats.slice(0,24),"Additional execution limitations are retained internally but omitted from this bounded display."],
    });
  }catch{throw new ApiError(503,"AUDIT_UNAVAILABLE","This saved audit cannot currently be displayed. Please try again later.");}
}

export async function handlePublicAudit(request:Request,id:string,c:PublicAuditContext){
  const requestId=opaqueId();
  try{
    if(c.secret.length<32||!c.networkIdentity)throw new ApiError(503,"AUDIT_UNAVAILABLE","Audit access is not configured yet.");
    const now=(c.now??Date.now)(),start=Math.floor(now/60000)*60000;
    const subject=await digest(c.secret,JSON.stringify(["quota","audit_read_network_minute",start,c.networkIdentity]));
    const quota=await c.db.prepare(`INSERT INTO cm_rate_limit_buckets (rule,subject_digest,window_start,window_end,count,expires_at) VALUES ('audit_read_network_minute',?,?,?,1,?)
      ON CONFLICT(rule,subject_digest,window_start) DO UPDATE SET count=count+1 WHERE count<60 RETURNING count`).bind(subject,start,start+60000,start+60000+86400000).first();
    if(!quota)throw new ApiError(429,"RATE_LIMITED","Too many audit reads. Please try again shortly.",{retryable:true,retryAfter:Math.max(1,Math.ceil((start+60000-now)/1000))});
    if(request.method!=="GET")throw new ApiError(405,"METHOD_NOT_ALLOWED","Use GET to read an audit.");
    if(new URL(request.url).search)throw new ApiError(400,"INVALID_QUERY","Audit reads do not accept query parameters.");
    return apiResponse({data:await readPublicAudit(c.db,id,now),requestId},200,{"referrer-policy":"no-referrer","x-robots-tag":"noindex, nofollow"});
  }catch(error){return errorResponse(error,requestId);}
}
