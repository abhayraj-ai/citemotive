import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { Miniflare } from "miniflare";
import { handleDemoJourney } from "../lib/server/demo-journey.ts";
import { demoOperatorIdentity, handleDemoWorkspace, handleDemoReport } from "../lib/server/demo-workspace.ts";
import { inquiryConsent } from "../lib/inquiry-contract.ts";
import { sha256 } from "../lib/server/http.ts";

const origin="http://127.0.0.1:5174",prefix="/api/demo/journey/";
const workspacePrefix="/api/demo/workspace/",reportPrefix="/api/v1/shared-reports/";
const stopKey=Symbol.for("citemotive.local-demo.stop");
export async function stopLocalDemo(){await globalThis[stopKey]?.();}
export function localDemoPlugin(){
  let runtime,directory,disposal;
  function dispose(){return disposal??=(async()=>{await runtime?.dispose();if(directory)await rm(directory,{recursive:true,force:true});})();}
  return {name:"explicit-local-fictional-demo",apply:"serve",async configureServer(server){
    if(process.env.CITEMOTIVE_LOCAL_DEMO!=="1"||process.env.NODE_ENV==="production")throw new Error("The fictional demo requires explicit local mode.");
    if(server.config.server.host!=="127.0.0.1"||server.config.server.port!==5174||server.config.server.strictPort!==true)throw new Error("The fictional demo requires its fixed loopback-only listener.");
    directory=await mkdtemp(join(tmpdir(),"citemotive-web-demo-"));
    try{
      runtime=new Miniflare({modules:true,script:"export default {fetch(){return new Response('local fictional demo')}}",compatibilityDate:"2026-05-01",d1Databases:{DB:"fictional-web-demo"},d1Persist:directory});
      const db=await runtime.getD1Database("DB"),root=new URL("../",import.meta.url);
      const journal=JSON.parse(await readFile(new URL("drizzle/meta/_journal.json",root),"utf8"));
      for(const entry of journal.entries){const sql=await readFile(new URL(`drizzle/${entry.tag}.sql`,root),"utf8");for(const statement of sql.split("--> statement-breakpoint").map(s=>s.trim()).filter(Boolean))await db.prepare(statement).run();}
      await db.prepare("INSERT INTO cm_consent_versions (id,purpose,text,text_digest,published_at) VALUES (?,'inquiry_handling',?,?,?)").bind(inquiryConsent.version,inquiryConsent.text,await sha256(inquiryConsent.text),Date.now()-1).run();
      const now=Date.now();
      await db.prepare("INSERT INTO cm_operators (id,identity_issuer,identity_subject,display_name,active,version,created_at,updated_at) VALUES (?,?,?,'Fictional local operator',1,1,?,?)")
        .bind(randomBytes(16).toString("hex"),demoOperatorIdentity.issuer,demoOperatorIdentity.subject,now,now).run();
      const context={environment:"isolated-synthetic",db,origin,secret:randomBytes(32).toString("hex")};
      let loseAuditAck=process.env.CITEMOTIVE_DEMO_LOSE_ACK==="1";
      server.middlewares.use(async(req,res,next)=>{
        const selected=[prefix,workspacePrefix,reportPrefix].find(value=>req.url?.startsWith(value));
        if(!selected)return next();
        if(req.headers.host!==new URL(origin).host){res.writeHead(403);res.end();return;}
        const abort=new AbortController(),timer=setTimeout(()=>{abort.abort();if(!res.writableEnded)res.destroy();},30000);
        req.once("aborted",()=>abort.abort());res.once("close",()=>{if(!res.writableFinished)abort.abort();});
        try{
          const chunks=[];let bytes=0;
          for await(const chunk of req){bytes+=chunk.length;if(bytes>(selected===workspacePrefix?131072:16384)){res.writeHead(413);res.end();return;}chunks.push(chunk);}
          const url=new URL(req.url,origin),request=new Request(url,{method:req.method,headers:req.headers,...(chunks.length?{body:Buffer.concat(chunks)}:{}),signal:abort.signal});
          const handler=selected===workspacePrefix?handleDemoWorkspace:selected===reportPrefix?handleDemoReport:handleDemoJourney;
          const response=await handler(request,url.pathname.slice(selected.length).split("/"),context);
          if(loseAuditAck&&req.method==="POST"&&url.pathname===prefix+"audits"&&response.status===201){loseAuditAck=false;res.writeHead(503,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify({error:{code:"DEMO_LOST_ACK",message:"The demo deliberately hid the first save response. Retry the same request to recover its saved result."}}));return;}
          res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
        }catch{if(!res.headersSent)res.writeHead(503,{"content-type":"application/json","cache-control":"no-store"});res.end(JSON.stringify({error:{message:"The local demo is unavailable. Retry the same request."}}));}
        finally{clearTimeout(timer);}
      });
      globalThis[stopKey]=async()=>{await server.close();await dispose();};
      server.httpServer?.once("close",()=>{void dispose();});
    }catch(error){await dispose();throw error;}
  },async closeBundle(){await dispose();}};
}
