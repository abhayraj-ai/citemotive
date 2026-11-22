import { env } from "cloudflare:workers";
import { handleInquiry } from "@/lib/server/inquiries";
import { ApiError, errorResponse, opaqueId } from "@/lib/server/http";

export async function POST(request: Request) {
  // Disabled until trusted ingress, retention/recovery, consent publication and
  // operator access are verified. Never trust arbitrary forwarding headers.
  if (env.CM_INTAKE_READY !== "verified" || !env.DB || !env.CM_REQUEST_SECRET || !env.CM_PUBLIC_ORIGIN || env.CM_INGRESS !== "verified-sites") {
    return errorResponse(new ApiError(503,"INTAKE_UNAVAILABLE","Inquiry intake is not open yet. No details have been saved."),opaqueId());
  }
  const networkIdentity = request.headers.get("cf-connecting-ip");
  if (!networkIdentity) return errorResponse(new ApiError(503,"INTAKE_UNAVAILABLE","Inquiry intake is temporarily unavailable."),opaqueId());
  return handleInquiry(request,{db:env.DB,origin:env.CM_PUBLIC_ORIGIN,secret:env.CM_REQUEST_SECRET,networkIdentity});
}
