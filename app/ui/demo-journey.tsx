"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { demoJourneyBase, demoOrigins, demoPendingSchema, demoReceiptSchema, type DemoPending } from "@/lib/demo-journey-contract";
import { publicAuditSchema, auditCheckCatalog, type PublicAudit } from "@/lib/public-audit-contract";
import type { InquiryReceipt } from "@/lib/inquiry-contract";

const storageKey="citemotive:local-demo-pending:v1";
const id=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("");
function checkedAudit(input:unknown){const audit=publicAuditSchema.parse(input);if(audit.checkVersion!=="synthetic-technical-v1"||!Object.values(demoOrigins).some(origin=>origin===audit.websiteUrl)||Date.parse(audit.expiresAt)<=Date.now())throw new Error("This fictional audit is unavailable.");return audit;}
export function DemoJourney({auditId}:{auditId?:string}){
  const [ready,setReady]=useState<boolean|null>(null),[variant,setVariant]=useState<"before"|"after">("after"),[busy,setBusy]=useState(false);
  const [audit,setAudit]=useState<PublicAudit|null>(null),[receipt,setReceipt]=useState<InquiryReceipt|null>(null),[pending,setPending]=useState<DemoPending|null>(null);
  const [message,setMessage]=useState("Checking the local demonstration…");
  const current=useRef<DemoPending|null>(null),inFlight=useRef(false),alive=useRef(false),actionAbort=useRef<AbortController|null>(null),status=useRef<HTMLParagraphElement>(null);
  useEffect(()=>{
    alive.current=true;const abort=new AbortController();
    async function load(){try{
      const stored=sessionStorage.getItem(storageKey);let restored:DemoPending|null=null;
      if(stored){const parsed=demoPendingSchema.safeParse(JSON.parse(stored));if(!parsed.success)throw new Error("The demo retry state is invalid. Do not submit another request in this tab.");restored=parsed.data;current.current=restored;setPending(restored);if(restored.kind==="audit")setVariant(restored.variant);}
      const response=await fetch(`${demoJourneyBase}/status`,{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])});
      const reply=await response.json() as {ready?:boolean;synthetic?:boolean};
      if(!response.ok||reply.ready!==true||reply.synthetic!==true){if(!abort.signal.aborted){setReady(false);setMessage("This saved-workflow demo is available in the dedicated local preview only. The source comparison works on the normal website.");}return;}
      if(abort.signal.aborted)return;setReady(true);
      const requested=restored?.kind==="inquiry"?restored.auditId:auditId;
      if(requested){
        if(!/^[a-f0-9]{32}$/.test(requested))throw new Error("This saved audit link is invalid.");
        const result=await fetch(`${demoJourneyBase}/audits/${requested}`,{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])});
        const data=await result.json() as {data?:unknown};if(!result.ok)throw new Error("This local demo record is unavailable. It may have been removed when the preview stopped.");
        const saved=checkedAudit(data.data);if(saved.id!==requested)throw new Error("The saved audit did not match this link.");
        if(abort.signal.aborted)return;setAudit(saved);setVariant(saved.websiteUrl===demoOrigins.before?"before":"after");
      }
      setMessage(restored?"An earlier request has no confirmed result in this tab. Retry that exact request; the saved key is preserved.":requested?"Loaded from the local demo database.":"");
    }catch(error){if(!abort.signal.aborted){setReady(false);setMessage(error instanceof Error&&error.name!=="ZodError"?error.message:"The local demo is unavailable.");}}}
    void load();return()=>{alive.current=false;abort.abort();actionAbort.current?.abort();};
  },[auditId]);
  function keep(value:DemoPending){try{sessionStorage.setItem(storageKey,JSON.stringify(value));current.current=value;setPending(value);return true;}catch{setMessage("This demo needs temporary tab storage to preserve an exact retry. Nothing was submitted.");return false;}}
  function clear(){current.current=null;setPending(null);try{sessionStorage.removeItem(storageKey);}catch{/* A stale key can only replay its exact saved request. */}}
  async function send(value:DemoPending){
    if(!ready||inFlight.current)return;
    if(current.current&&JSON.stringify(current.current)!==JSON.stringify(value)){setMessage("Resolve the saved request before starting another one.");return;}
    if(!keep(value))return;
    inFlight.current=true;setBusy(true);setMessage(value.kind==="audit"?"Checking the fixed source and saving its audit…":"Saving the fictional inquiry…");
    const abort=new AbortController();actionAbort.current=abort;
    try{
      const response=await fetch(`${demoJourneyBase}/${value.kind==="audit"?"audits":"inquiries"}`,{method:"POST",headers:{"content-type":"application/json","idempotency-key":value.key},
        body:JSON.stringify(value.kind==="audit"?{variant:value.variant}:{auditId:value.auditId}),signal:AbortSignal.any([abort.signal,AbortSignal.timeout(25000)])});
      const reply=await response.json() as {data?:unknown;error?:{message?:string}};
      if(response.status!==201){
        if([400,403,413,415,422].includes(response.status))clear();
        const wait=response.headers.get("retry-after");
        throw new Error((typeof reply.error?.message==="string"?reply.error.message:"The save could not be confirmed. Keep this tab and retry the same request.")+(wait?` Wait ${wait} seconds before retrying.`:""));
      }
      if(!alive.current)return;
      if(value.kind==="audit"){
        const saved=checkedAudit(reply.data);if(saved.websiteUrl!==demoOrigins[value.variant])throw new Error("The saved result did not match this example. Retry the same request.");
        setAudit(saved);setReceipt(null);window.history.replaceState(null,"",`/demo/journey?auditId=${saved.id}`);setMessage("Audit saved. The link below reopens this database record.");
      }else{setReceipt(demoReceiptSchema.parse(reply.data));setMessage("Fictional inquiry saved and linked to this audit. No email, payment or real customer engagement.");}
      clear();
    }catch(error){if(alive.current)setMessage(error instanceof Error&&!["ZodError","TimeoutError","AbortError"].includes(error.name)?error.message:"The result could not be confirmed. Retry the same request; its key has been kept.");}
    finally{inFlight.current=false;if(alive.current){setBusy(false);requestAnimationFrame(()=>status.current?.focus());}}
  }
  return <main className="shell content-main journey-main"><p className="eyebrow">THE WORKFLOW LAB</p><h1>Try the audit workflow.</h1>
    <p className="journey-disclosure"><strong>Fictional FlowLedger, not a customer result.</strong> No live scan, personal details, email or payment.</p>
    <ol className="journey-steps" aria-label="Demo progress"><li aria-current={!audit?"step":undefined}><span>01</span> Create audit</li><li aria-current={audit&&!receipt?"step":undefined}><span>02</span> Inspect saved report</li><li aria-current={receipt?"step":undefined}><span>03</span> Save fictional inquiry</li></ol>
    <p ref={status} tabIndex={-1} role="status" aria-live="polite" className="journey-status">{message}</p>
    {pending?<div className="journey-retry"><p>Pending {pending.kind}. The original inputs and request key are locked for a safe retry, including after a reload.</p><Button variant="outline" disabled={!ready||busy} onClick={()=>void send(pending)}>{busy?"Checking saved request…":"Retry the same request"}</Button></div>:null}
    {!audit?<section className="journey-card" aria-labelledby="example-heading"><h2 id="example-heading">Choose a source version</h2><RadioGroup value={variant} onValueChange={value=>{if(value==="before"||value==="after")setVariant(value);}} disabled={!ready||busy||!!pending} aria-label="Fictional example" className="journey-choices">
      {(["before","after"] as const).map(value=><label key={value} className="journey-choice" htmlFor={`journey-${value}`}><RadioGroupItem id={`journey-${value}`} value={value}/><span><strong>{value==="before"?"Before improvements":"After improvements"}</strong><small>{value==="before"?"Original source files":"Improved source files"}</small></span></label>)}
    </RadioGroup><Button className="primary-cta" disabled={!ready||busy||!!pending} onClick={()=>void send({version:1,kind:"audit",variant,key:id()})}>{busy?"Saving example…":"Create and save example audit"}</Button><p className="field-help">Two audit requests per example per hour, including retries. This demonstration keeps the product’s request limits.</p></section>:<>
      <section className="journey-card" aria-labelledby="saved-heading"><p className="eyebrow">SAVED FICTIONAL AUDIT</p><h2 id="saved-heading">{audit.websiteUrl===demoOrigins.before?"Before improvements":"After improvements"}</h2><div className="audit-counts">{(["pass","review","unknown"] as const).map(result=><p key={result}><strong>{audit.findings.filter(f=>f.result===result).length}</strong> {result}</p>)}</div><p>These are technical checks, not an AI visibility score.</p><p className="field-help">Checked {audit.checkedAt} · {audit.checkVersion}</p><a className="text-link" href={`/demo/journey?auditId=${audit.id}`}>Reopen the saved report</a><details className="journey-findings"><summary>Inspect all {audit.findings.length} findings</summary>{audit.findings.map(f=><article key={f.code}><h3>{auditCheckCatalog[f.code][0]} <span className={`finding-status status-${f.result}`}>{f.result}</span></h3><p>{f.explanation}</p><p>{f.suggestedAction}</p></article>)}<h3>Limitations</h3><ul>{audit.limitations.map((value,i)=><li key={i}>{value}</li>)}</ul></details></section>
      <section className="journey-card" aria-labelledby="inquiry-heading"><p className="eyebrow">FICTIONAL HANDOFF</p><h2 id="inquiry-heading">Attach a pilot inquiry</h2><p>The demo uses “Fictional FlowLedger buyer” and <code>fictional@example.com</code>. It records an invented inquiry and consent fixture, not your personal details or actual customer consent.</p>{receipt?<div className="inquiry-receipt"><h3>Fictional inquiry saved</h3><p>Receipt: <code>{receipt.receiptId}</code></p><p>This confirms storage only. No email, payment, booking or customer engagement.</p><a className="text-link" href="/demo/workspace">Continue in the fictional delivery workspace →</a></div>:<Button className="primary-cta" disabled={!ready||busy||!!pending} onClick={()=>void send({version:1,kind:"inquiry",auditId:audit.id,key:id()})}>Save fictional inquiry</Button>}</section>
    </>}
    <p className="field-help">Records survive reloads while this preview runs. Stopping it removes the isolated demo database. Only a temporary retry key and fictional example reference are kept in this tab. Results demonstrate technical checks and saving—not increased reach.</p>
    <nav className="journey-links" aria-label="Demo navigation">{ready?<a className="text-link" href="/demo/workspace">Open fictional workspace</a>:null}<a className="text-link" href="/demo">Compare both source versions</a>{audit&&!pending?<a className="text-link" href="/demo/journey">Choose another example</a>:null}<a className="text-link" href="/methodology">What would prove increased reach?</a></nav>
  </main>;
}
