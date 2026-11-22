import { env } from "cloudflare:workers";
import { ApiError,errorResponse,opaqueId } from "@/lib/server/http";
import { handleSharedReport } from "@/lib/server/shared-reports";

async function handler(request:Request,{params}:{params:Promise<{path:string[]}>}){
  // Deployment verification must prove trusted ingress and authoritative reads.
  // This is independent of the operator gate; there is no development bypass.
  if(env.CM_REPORT_ACCESS_READY!=="verified"||env.CM_INGRESS!=="verified-sites"||!env.DB||!env.CM_REQUEST_SECRET||!env.CM_PUBLIC_ORIGIN)
    return errorResponse(new ApiError(503,"REPORT_ACCESS_UNAVAILABLE","Confidential report access is not open yet."),opaqueId());
  const networkIdentity=request.headers.get("cf-connecting-ip");
  if(!networkIdentity)return errorResponse(new ApiError(503,"REPORT_ACCESS_UNAVAILABLE","Report access is temporarily unavailable."),opaqueId());
  try{return await handleSharedReport(request,(await params).path,{db:env.DB.withSession("first-primary"),origin:env.CM_PUBLIC_ORIGIN,secret:env.CM_REQUEST_SECRET,networkIdentity});}
  catch(error){return errorResponse(error,opaqueId());}
}
export const GET=handler;
export const POST=handler;
export const DELETE=handler;
