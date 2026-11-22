// Explicit local-only test harness. Never imported by the production Worker.
import { createServer } from "vite";
import react from "@vitejs/plugin-react";
import { Miniflare } from "miniflare";
import { readFile,mkdtemp,rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { handleOperator } from "../lib/server/operator-api.ts";
import { handleSharedReport } from "../lib/server/shared-reports.ts";
import { handleInquiry } from "../lib/server/inquiries.ts";
import { handlePublicAudit } from "../lib/server/public-audits.ts";
import { analyzeHtml } from "../lib/audit-core.ts";
import { demoFixtures } from "../lib/demo-fixtures.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { opaqueId,sha256 } from "../lib/server/http.ts";

if(process.env.NODE_ENV==="production")throw new Error("Synthetic browser harness is local-test only.");
const root=resolve(fileURLToPath(new URL("..",import.meta.url))),origin="http://127.0.0.1:4179";
const directory=await mkdtemp(join(tmpdir(),"citemotive-browser-test-"));
const runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('synthetic')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"browser-test"},d1Persist:directory});
let server;
let loseReportAcknowledgment=process.argv.includes("--lose-next-report-ack");
async function cleanup(){await server?.close();await runtime.dispose();await rm(directory,{recursive:true,force:true});}
try{
  const db=await runtime.getD1Database("DB"),now=Date.now(),operatorId=opaqueId();
  const journal=JSON.parse(await readFile(join(root,"drizzle/meta/_journal.json"),"utf8"));
  for(const entry of journal.entries){const sql=await readFile(join(root,`drizzle/${entry.tag}.sql`),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(v=>v.trim()).filter(Boolean))await db.prepare(statement).run();}
  await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,'synthetic-browser','operator','Synthetic test operator',1,1,?,?)").bind(operatorId,now,now).run();
  await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),now-1).run();
  const context={db,identity:{issuer:"synthetic-browser",subject:"operator"},origin,secret:"isolated-browser-fixture-not-production",reportSharingReady:true,now:()=>Date.now()};
  const inquiry={name:"Synthetic FlowLedger buyer",email:"synthetic@example.com",websiteUrl:"https://example.com/",challenge:"Synthetic test only; no customer results",consent:{accepted:true,textVersion:inquiryConsent.version}};
  const submitted=await handleInquiry(new Request(origin+"/api/v1/inquiries",{method:"POST",headers:{origin,"content-type":"application/json","idempotency-key":opaqueId()},body:JSON.stringify(inquiry)}),{...context,networkIdentity:"synthetic-browser"});
  if(submitted.status!==201)throw new Error("Synthetic inquiry setup failed");
  const inquiryId=(await db.prepare("SELECT id FROM cm_inquiries").first()).id;
  let csrf="";
  async function api(method,path,body,headers={}){
    const response=await handleOperator(new Request(origin+"/api/v1/operator/"+path,{method,headers:{origin,"content-type":"application/json","x-csrf-token":csrf,...headers},...(body?{body:JSON.stringify(body)}:{})}),path.split("/"),context);
    const result=await response.json();if(!response.ok)throw new Error(JSON.stringify(result));return result.data;
  }
  csrf=(await api("GET","me")).csrfToken;
  const pilot=await api("POST","pilots",{inquiryId,customerName:"Synthetic FlowLedger",websiteUrl:"https://example.com/",scopeSummary:"Synthetic six-week pilot; 25 questions, up to three page improvements. No real approval or payment."},{"idempotency-key":opaqueId()});
  const base=`pilots/${pilot.id}`;
  const questions=Array.from({length:25},(_,i)=>({questionId:opaqueId(),text:`Synthetic buyer question ${i+1}: which invoice tool supports small teams?`,intent:"evaluate",language:"en",market:"Canada",researchNotes:"Invented test question"}));
  await api("PUT",base+"/question-set",{questions,agreement:{agreedBy:"Synthetic customer",agreedAt:new Date(now-20000).toISOString(),agreementReference:"Synthetic question approval"}},{"if-none-match":"*"});
  await api("PATCH",base,{status:"active",agreement:{scopeReference:"Synthetic scope",accessArrangementReference:"No live access",paymentArrangementReference:"No payment",agreedStartDate:new Date(now).toISOString().slice(0,10),confirmedBy:"Synthetic buyer",confirmedAt:new Date(now-20000).toISOString()}},{"if-match":'"v2"'});
  await api("POST",base+"/observations",{questionSetRevision:1,questionId:questions[0].questionId,promptText:questions[0].text,platform:"Synthetic assistant",model:null,collectionMethod:"manual_ui",searchMode:"disabled",language:"en",market:"Canada",observedAt:new Date(now-10000).toISOString(),runStatus:"success",sourceReference:"Synthetic transcript",responseText:"Fictional response used to test the workspace. No AI model was queried.",citations:[],mentioned:true,recommended:false,cited:null,failureReason:null},{"idempotency-key":opaqueId()});
  await api("POST",base+"/outcomes",{periodStart:new Date(now-86400000*7).toISOString(),periodEnd:new Date(now-10000).toISOString(),metric:"ai_referral_visits",value:null,sourceReference:"Synthetic analytics fixture",method:"Manual export",definition:"Visits from agreed AI referral domains",limitations:"Not a real performance result",missingReason:"Analytics unavailable in fixture"},{"idempotency-key":opaqueId()});
  await api("POST",base+"/improvements",{pageUrl:"https://flowledger.example/product",rationale:"Explain who the product is for",proposedChange:"Synthetic proposal: add a factual product summary. Not published."},{"idempotency-key":opaqueId()});
  const observations=await api("GET",base+"/observations"),outcomes=await api("GET",base+"/outcomes"),improvements=await api("GET",base+"/improvements");
  await api("POST",base+"/reports",{kind:"weekly",periodStart:new Date(now-8*86400000).toISOString(),periodEnd:new Date(now).toISOString(),summary:"Synthetic confidential report. No real AI model, customer, approval, payment or reach result.",limitations:"Invented fixture for access verification only.",baselineObservationIds:[observations[0].id],followupObservationIds:[],improvementRevisionIds:[improvements[0].currentRevision.id],outcomes:[{id:outcomes[0].id,sourceLabel:"Synthetic analytics fixture"}],auditFindings:[]},{"idempotency-key":opaqueId()});
  await api("PATCH",base+`/improvements/${improvements[0].id}`,{action:"revise",pageUrl:"https://flowledger.example/product",rationale:"Synthetic later proposal",proposedChange:"Synthetic revision two; separate from the historical first proposal."},{"if-match":'"v1"'});
  const auditId=opaqueId(),finding={id:"synthetic-description",label:"Synthetic product description",category:"Content",status:"pass",evidence:"Fictional test description is present.",action:"Verify every claim before publication."};
  await db.prepare("INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at) VALUES (?,'https://example.com/','complete',?,'synthetic-browser-v1',?,'[]',?)").bind(auditId,now,JSON.stringify([finding]),now+90*86400000).run();
  await db.prepare("UPDATE cm_inquiries SET audit_id=? WHERE id=?").bind(auditId,inquiryId).run();
  const publicAuditId=opaqueId(),fixture=demoFixtures.after;
  const publicFindings=analyzeHtml(fixture.html,{status:null,text:""},{status:200,text:fixture.sitemap},"https://example.com/");
  await db.prepare("INSERT INTO cm_public_audits (id,website_origin,status,checked_at,check_version,findings_json,limitations_json,expires_at) VALUES (?,'https://example.com/','partial',?,'synthetic-browser-v1',?,?,?)").bind(publicAuditId,now,JSON.stringify(publicFindings),JSON.stringify(["Synthetic fixture only. No website or AI service was contacted; these are not customer results."]),now+90*86400000).run();
  server=await createServer({root,configFile:false,plugins:[react(),{name:"synthetic-browser-only",configureServer(vite){vite.middlewares.use(async(req,res,next)=>{
    try{
      if(req.headers.host!=="127.0.0.1:4179"){res.statusCode=403;res.end();return;}
      const url=new URL(req.url,origin);
      if(url.pathname.startsWith("/api/v1/operator/")||url.pathname.startsWith("/api/v1/shared-reports/")||url.pathname.startsWith("/api/v1/audits/")||url.pathname==="/api/v1/inquiries"){
        const chunks=[];let bytes=0;for await(const chunk of req){bytes+=chunk.length;if(bytes>131072){res.statusCode=413;res.end();return;}chunks.push(chunk);}
        const request=new Request(url,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})});
        const publicContext={...context,networkIdentity:"synthetic-browser"};
        const response=url.pathname.startsWith("/api/v1/operator/")?await handleOperator(request,url.pathname.slice("/api/v1/operator/".length).split("/"),context):url.pathname.startsWith("/api/v1/audits/")?await handlePublicAudit(request,url.pathname.slice("/api/v1/audits/".length),publicContext):url.pathname==="/api/v1/inquiries"?await handleInquiry(request,publicContext):await handleSharedReport(request,url.pathname.slice("/api/v1/shared-reports/".length).split("/"),publicContext);
        if(loseReportAcknowledgment&&req.method==="POST"&&/\/pilots\/[a-f0-9]{32}\/reports$/.test(url.pathname)&&response.status===201){loseReportAcknowledgment=false;res.statusCode=503;res.setHeader("content-type","application/json");res.end(JSON.stringify({error:{code:"SERVICE_UNAVAILABLE",message:"Synthetic lost acknowledgment after the report was saved.",retryable:false},requestId:opaqueId()}));return;}
        res.statusCode=response.status;response.headers.forEach((value,key)=>res.setHeader(key,value));res.end(await response.text());return;
      }
      if(url.pathname==="/"||url.pathname==="/inquire"||/^\/(?:reports|audits)\/[a-f0-9]{32}$/.test(url.pathname)){
        const entry=url.pathname==="/"?"operator-fixture":url.pathname==="/inquire"||url.pathname.startsWith("/audits/")?"public-audit-fixture":"shared-report-fixture";
        const html=await vite.transformIndexHtml(url.pathname,`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><title>Synthetic Citemotive access test</title></head><body><div id="root"></div><script type="module" src="/tests/${entry}.tsx"></script></body></html>`);res.setHeader("content-type","text/html");res.setHeader("cache-control","no-store");res.end(html);return;
      }
      next();
    }catch{res.statusCode=500;res.end("Synthetic browser harness error");}
  });}}],resolve:{alias:{"@":root}},server:{host:"127.0.0.1",port:4179,strictPort:true}});
  await server.listen();console.log(`Synthetic disposable workspace: ${origin}`);
  console.log(`Synthetic saved audit: ${origin}/audits/${publicAuditId}`);
  // This standalone fixture owns the process. Library signal handlers can exit
  // before asynchronous database cleanup, so replace them with one owner.
  let stopping=false;
  for(const signal of ["SIGINT","SIGTERM"]){process.removeAllListeners(signal);process.once(signal,()=>{if(stopping)return;stopping=true;void cleanup().then(()=>process.exit(0),()=>process.exit(1));});}
}catch(error){await cleanup();throw error;}
