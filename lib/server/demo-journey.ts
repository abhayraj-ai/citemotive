import { demoAuditInput, demoInquiryInput, demoOrigins } from "../demo-journey-contract.ts";
import { demoFixtures } from "../demo-fixtures.ts";
import { analyzeHtml } from "../audit-core.ts";
import { inquiryConsent } from "../inquiry-contract.ts";
import { handleAuditCreation } from "./audit-creation.ts";
import { handleInquiry } from "./inquiries.ts";
import { handlePublicAudit, readPublicAudit } from "./public-audits.ts";
import { ApiError, boundedJson, errorResponse, opaqueId } from "./http.ts";
import type { Database } from "./operator-auth.ts";

// Local preview adapter only. No production route imports it. Fixed synthetic
// inputs exercise actual persistence; no submitted URL is fetched or accepted.
export async function handleDemoJourney(request: Request, parts: string[], c: { environment: "isolated-synthetic"; db: Database; origin: string; secret: string }) {
  try {
    if(c.environment!=="isolated-synthetic") throw new ApiError(503,"DEMO_UNAVAILABLE","The local demonstration is unavailable.");
    if(new URL(request.url).search) throw new ApiError(400,"INVALID_QUERY","The demo API does not accept query parameters.");
    const context={...c,networkIdentity:"local-fixed-demo"};
    if(request.method==="GET"&&parts.length===1&&parts[0]==="status") return Response.json({ready:true,synthetic:true},{headers:{"cache-control":"no-store"}});
    if(request.method==="GET"&&parts.length===2&&parts[0]==="audits")return handlePublicAudit(request,parts[1],context);
    if(request.method!=="POST")throw new ApiError(405,"METHOD_NOT_ALLOWED","Use the displayed demo controls.");
    const input=await boundedJson(request,c.origin);
    let path:string,body:unknown;
    if(parts.length===1&&parts[0]==="audits") {
      const parsed=demoAuditInput.safeParse(input);if(!parsed.success)throw new ApiError(422,"VALIDATION_ERROR","Choose one of the two fictional examples.");
      const variant=parsed.data.variant,f=demoFixtures[variant],websiteUrl=demoOrigins[variant];
      path="/api/v1/audits";body={websiteUrl};
      const inner=new Request(c.origin+path,{method:"POST",headers:request.headers,body:JSON.stringify(body),signal:request.signal});
      return handleAuditCreation(inner,{...context,scanner:{kind:"synthetic-fixtures",run:async(origin,signal)=>{
        signal.throwIfAborted();return JSON.stringify({findings:analyzeHtml(f.html.replaceAll("https://flowledger.example",origin.slice(0,-1)),{status:200,text:f.robots},{status:f.sitemapStatus,text:f.sitemap},origin).map(({id,status})=>({id,status}))});
      }}});
    }
    if(parts.length===1&&parts[0]==="inquiries") {
      const parsed=demoInquiryInput.safeParse(input);if(!parsed.success)throw new ApiError(422,"VALIDATION_ERROR","Choose the saved fictional audit.");
      const audit=await readPublicAudit(c.db,parsed.data.auditId,Date.now());
      if(!Object.values(demoOrigins).some(origin=>origin===audit.websiteUrl)||audit.checkVersion!=="synthetic-technical-v1")throw new ApiError(422,"INVALID_AUDIT","Only this demo's fictional audits can be attached.");
      path="/api/v1/inquiries";body={name:"Fictional FlowLedger buyer",email:"fictional@example.com",websiteUrl:audit.websiteUrl,challenge:"Fictional pilot inquiry created by the local workflow demo. No actual customer consent, booking, payment or email.",auditId:audit.id,consent:{accepted:true,textVersion:inquiryConsent.version}};
      return handleInquiry(new Request(c.origin+path,{method:"POST",headers:request.headers,body:JSON.stringify(body),signal:request.signal}),context);
    }
    throw new ApiError(404,"NOT_FOUND","This demo action is unavailable.");
  }catch(error){return errorResponse(error,opaqueId());}
}
