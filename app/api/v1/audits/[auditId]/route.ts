import { env } from "cloudflare:workers";
import { handlePublicAudit } from "@/lib/server/public-audits";
import { ApiError,errorResponse,opaqueId } from "@/lib/server/http";
export async function GET(request:Request,{params}:{params:Promise<{auditId:string}>}){
  if(env.CM_AUDIT_READ_READY!=="verified"||env.CM_INGRESS!=="verified-sites"||!env.DB||!env.CM_REQUEST_SECRET||!request.headers.get("cf-connecting-ip"))return errorResponse(new ApiError(503,"AUDIT_UNAVAILABLE","Saved audit access is not open yet. The synthetic demo remains available."),opaqueId());
  const {auditId}=await params;
  return handlePublicAudit(request,auditId,{db:env.DB.withSession("first-primary"),secret:env.CM_REQUEST_SECRET,networkIdentity:request.headers.get("cf-connecting-ip")!});
}
