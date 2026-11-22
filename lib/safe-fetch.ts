import { isPublicIP, normalizeWebsite } from "./audit-core";
export class AuditError extends Error {}
async function publicHost(host:string){
  const results=await Promise.all(["A","AAAA"].map(async type=>{const r=await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,{headers:{accept:"application/dns-json"},signal:AbortSignal.timeout(4000)});if(!r.ok)throw new AuditError("We couldn’t verify that website’s address. Please try again.");return await r.json() as {Status:number;Answer?:{type:number;data:string}[]}}));
  if(results.some(x=>x.Status!==0&&x.Status!==3))throw new AuditError("The website’s DNS lookup is unavailable. Please try again.");
  const ips=results.flatMap(x=>x.Answer||[]).filter(a=>a.type===1||a.type===28).map(a=>a.data);
  if(!ips.length||ips.some(ip=>!isPublicIP(ip)))throw new AuditError("Please enter a website that resolves to a public internet address.");
}
export async function safeFetch(input:string,maxBytes=850000){
 let url=new URL(input);for(let i=0;i<4;i++){
   normalizeWebsite(url.href);await publicHost(url.hostname);
   const controller=new AbortController();const timeout=setTimeout(()=>controller.abort(),7000);
   try{const r=await fetch(url.href,{redirect:"manual",signal:controller.signal,headers:{"user-agent":"CitemotiveAudit/1.0 (public website discovery audit)",accept:"text/html,application/xml,text/plain;q=0.9,*/*;q=0.1"}});
    if([301,302,303,307,308].includes(r.status)){const location=r.headers.get("location");await r.body?.cancel();if(!location)throw new AuditError("The website returned an incomplete redirect.");url=new URL(location,url);continue}
    const reader=r.body?.getReader();let bytes=0;const decoder=new TextDecoder();let text="";if(reader){while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes){await reader.cancel();throw new AuditError("This page is too large for the free audit. Request a manual review.")}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}
    return {status:r.status,text,url:url.href,headers:r.headers};
   }catch(e){if(e instanceof AuditError)throw e;throw new AuditError("The website did not respond in time or could not be reached. Please try again.")}finally{clearTimeout(timeout)}
 }throw new AuditError("This website redirects too many times to complete the audit.");
}
