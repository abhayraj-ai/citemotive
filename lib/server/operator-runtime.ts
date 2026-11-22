import { env } from "cloudflare:workers";
import { getChatGPTUser } from "@/app/chatgpt-auth";
import { ApiError } from "./http";
import type { OperatorContext } from "./operator-auth";

export async function operatorRuntime():Promise<OperatorContext>{
  if(env.CM_OPERATOR_READY!=="verified"||env.CM_INGRESS!=="verified-sites"||!env.DB||!env.CM_REQUEST_SECRET||!env.CM_PUBLIC_ORIGIN)
    throw new ApiError(503,"OPERATOR_UNAVAILABLE","Operator access is not configured yet.");
  const user=await getChatGPTUser();
  return {db:env.DB.withSession("first-primary"),identity:user?{issuer:"sites:appgprj_6ab3b14391448191a8c50ee32c367bfe",subject:user.userId}:null,origin:env.CM_PUBLIC_ORIGIN,secret:env.CM_REQUEST_SECRET,reportSharingReady:env.CM_REPORT_ACCESS_READY==="verified"};
}
