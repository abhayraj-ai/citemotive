"use client";
import { useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import { publicAuditSchema,auditCheckCatalog,type PublicAudit } from "@/lib/public-audit-contract";

export function PublicAuditView({auditId}:{auditId:string}){
  const [audit,setAudit]=useState<PublicAudit|null>(null),[message,setMessage]=useState("Loading saved audit…"),[attempt,setAttempt]=useState(0),[busy,setBusy]=useState(true);
  useEffect(()=>{
    const abort=new AbortController();let generation=0,alive=true;
    async function load(){const current=++generation;setAudit(null);setBusy(true);setMessage("Loading saved audit…");
      try{const response=await fetch(`/api/v1/audits/${encodeURIComponent(auditId)}`,{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])});const reply=await response.json() as {data?:unknown;error?:{message?:string}};
        if(!response.ok)throw new Error(reply.error?.message??"This audit is unavailable.");
        const data=publicAuditSchema.parse(reply.data);
        if(data.id!==auditId||Date.parse(data.expiresAt)<=Date.now())throw new Error("This audit is no longer available.");
        if(alive&&current===generation){setAudit(data);setMessage("");}
      }catch(error){if(alive&&current===generation)setMessage(error instanceof Error&&error.name!=="ZodError"?error.message:"This audit cannot currently be displayed.");}
      finally{if(alive&&current===generation)setBusy(false);}
    }
    function hide(){generation++;setAudit(null);}
    function restore(){if(document.visibilityState!=="hidden")void load();else hide();}
    void load();window.addEventListener("pagehide",hide);window.addEventListener("pageshow",restore);document.addEventListener("visibilitychange",restore);
    return()=>{alive=false;abort.abort();window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",restore);document.removeEventListener("visibilitychange",restore);};
  },[auditId,attempt]);
  useEffect(()=>{if(!audit)return;const deadline=Date.parse(audit.expiresAt);const timer=setTimeout(()=>{if(Date.now()<deadline){setAttempt(n=>n+1);return;}setAudit(null);setMessage("This audit has expired. You can make a direct inquiry without an audit.");},Math.min(2147483647,Math.max(0,deadline-Date.now())));return()=>clearTimeout(timer);},[audit]);
  return <main className="shell content-main saved-audit"><p className="eyebrow">SAVED PUBLIC REPORT</p><h1>Technical website audit</h1>
    <p className="audit-disclaimer">This audit does not measure AI recommendations, actual indexing or product reach.</p>
    {message?<p role="status" className="evidence-notice">{message}</p>:null}
    {!audit&&!busy?<div className="audit-actions"><Button variant="outline" onClick={()=>setAttempt(n=>n+1)}>Try loading again</Button><a href="/demo" className="text-link">Explore the synthetic demo</a><a href="/inquire" className="text-link">Make a direct inquiry</a></div>:null}
    {audit?<><section aria-label="Audit summary" className="audit-summary"><h2>{new URL(audit.websiteUrl).hostname}</h2><p>Checked {audit.checkedAt} (UTC) · {audit.checkVersion}</p><p>Unlisted public report, not confidential. Available until {audit.expiresAt} (UTC).</p><p><strong>{audit.status==="partial"?"Partial results — some evidence could not be verified.":"Checks completed — this does not mean every finding passed."}</strong></p><div className="audit-counts">{(["pass","review","unknown"] as const).map(result=><p key={result}><strong>{audit.findings.filter(f=>f.result===result).length}</strong> {result.charAt(0).toUpperCase()+result.slice(1)}</p>)}</div></section>
      <section aria-label="Technical findings" className="saved-findings">{audit.findings.map(f=><article key={f.code}><p className="label-pill">{f.result.toUpperCase()}</p><h2>{auditCheckCatalog[f.code][0]}</h2><p>{f.explanation}</p><p><strong>Suggested action:</strong> {f.suggestedAction}</p><p className="field-help">Evidence URL: <a href={f.evidence.url} rel="noreferrer noopener" target="_blank">{f.evidence.url}</a> · HTTP status: {f.evidence.httpStatus??"not available"} · {f.evidence.observedAt} (UTC)</p></article>)}</section>
      <section className="audit-summary" aria-label="Audit limitations"><h2>What this tells you—and what it doesn’t</h2><ul>{audit.limitations.map((text,i)=><li key={i}>{text}</li>)}</ul><p>No guaranteed rankings, AI recommendations or product reach.</p><a className="text-link" href={`/inquire?auditId=${audit.id}`}>Discuss a six-week pilot →</a></section></>:null}
  </main>;
}
