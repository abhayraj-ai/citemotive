"use client";
import { useEffect,useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { inquiryConsent, type InquiryReceipt } from "@/lib/inquiry-contract";
import { publicAuditSchema,type PublicAudit } from "@/lib/public-audit-contract";

type ApiReply = {data?:InquiryReceipt;error?:{message:string;code:string;retryable:boolean;fieldErrors:{field:string;message:string}[]}};
export function InquiryForm({ready,auditId}:{ready:boolean;auditId?:string}) {
  const [attachedAudit,setAttachedAudit]=useState<PublicAudit|null>(null),[auditLoading,setAuditLoading]=useState(!!auditId),[auditMessage,setAuditMessage]=useState(""),[website,setWebsite]=useState("");
  useEffect(()=>{if(!auditId)return;let alive=true;const abort=new AbortController();
    async function load(){try{
      if(!/^[a-f0-9]{32}$/.test(auditId!))throw new Error("That audit reference is invalid. You can continue without it.");
      const response=await fetch(`/api/v1/audits/${auditId}`,{cache:"no-store",signal:AbortSignal.any([abort.signal,AbortSignal.timeout(15000)])});const reply=await response.json() as {data?:unknown};
      if(!response.ok)throw new Error("The audit could not be loaded. You can continue with a direct inquiry.");
      const audit=publicAuditSchema.parse(reply.data);if(audit.id!==auditId||Date.parse(audit.expiresAt)<=Date.now())throw new Error("The audit has expired. You can continue with a direct inquiry.");
      if(alive){setAttachedAudit(audit);setWebsite(value=>value||audit.websiteUrl);}
    }catch{if(alive)setAuditMessage("The audit is unavailable. No audit will be attached; you can enter your homepage and continue with a direct inquiry.");}
    finally{if(alive)setAuditLoading(false);}}
    void load();return()=>{alive=false;abort.abort();};
  },[auditId]);
  const [busy,setBusy] = useState(false);
  const [accepted,setAccepted] = useState(false);
  const [error,setError] = useState("");
  const [fieldErrors,setFieldErrors] = useState<Record<string,string>>({});
  const [receipt,setReceipt] = useState<InquiryReceipt|null>(null);
  // No contact values or retry keys in persistent browser storage.
  const pending = useRef<{key:string;body:string}|null>(null);
  const inFlight = useRef(false);
  const status = useRef<HTMLDivElement>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready || auditLoading || inFlight.current) return;
    const data = new FormData(event.currentTarget);
    const body = JSON.stringify({name:String(data.get("name")??""),email:String(data.get("email")??""),websiteUrl:String(data.get("websiteUrl")??""),challenge:String(data.get("challenge")??""),consent:{accepted,textVersion:inquiryConsent.version},...(attachedAudit?{auditId:attachedAudit.id}:{})});
    if (pending.current && pending.current.body !== body) {
      setError("A previous submission has an uncertain result. Restore its details and retry before starting another inquiry."); return;
    }
    pending.current ??= {body,key:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")};
    inFlight.current=true; setBusy(true);setError("");setFieldErrors({});
    try {
      const response=await fetch("/api/v1/inquiries",{method:"POST",headers:{"content-type":"application/json","idempotency-key":pending.current.key},body:pending.current.body,signal:AbortSignal.timeout(25000)});
      const reply=await response.json() as ApiReply;
      if (!response.ok || !reply.data) {
        if ([400,403,413,415,422].includes(response.status)) pending.current=null;
        setFieldErrors(Object.fromEntries((reply.error?.fieldErrors??[]).map(item=>[item.field,item.message])));
        throw new Error(reply.error?.message??"We could not confirm that your inquiry was saved. Retry without changing the form.");
      }
      setReceipt(reply.data);pending.current=null;
    } catch(err) {
      setError(err instanceof Error && err.name!=="TimeoutError" ? err.message : "We could not confirm the result. Keep these details and retry; the same request key will be reused.");
    } finally {inFlight.current=false;setBusy(false);requestAnimationFrame(()=>status.current?.focus());}
  }
  if(receipt) return <div className="inquiry-receipt" ref={status} tabIndex={-1} role="status"><p className="eyebrow">INQUIRY SAVED</p><h2>We have your request.</h2><p>Receipt: <code>{receipt.receiptId}</code></p><p>This confirms storage only. It is not a booking, payment, or confirmation that an email was sent.</p><a href={attachedAudit?`/audits/${attachedAudit.id}`:"/demo"} className="text-link">{attachedAudit?"Return to the saved audit":"Return to the evidence demo"}</a></div>;
  return <form className="inquiry-form" onSubmit={submit} aria-describedby={!ready?"intake-status":undefined}>
    {!ready?<div id="intake-status" className="evidence-notice"><strong>Preview — customer intake is not open yet.</strong><p>These fields are disabled. Please do not send personal or customer information while setup is in progress.</p></div>:null}
    {auditLoading?<p role="status">Checking the linked audit…</p>:null}
    {auditMessage?<p role="status" className="field-help">{auditMessage}</p>:null}
    {attachedAudit?<div className="evidence-notice"><p>Linked audit: <a href={`/audits/${attachedAudit.id}`}>{attachedAudit.websiteUrl}</a></p><p>This association is not proof that you own the website.</p><Button type="button" variant="outline" disabled={busy||!!pending.current} onClick={()=>{setAttachedAudit(null);setAuditMessage("The audit was removed. Your form values have been kept.");setFieldErrors({});}}>Remove audit reference</Button>{fieldErrors.auditId?<p className="form-error">{fieldErrors.auditId}</p>:null}</div>:null}
    <fieldset disabled={!ready||busy||auditLoading}><legend className="sr-only">Pilot inquiry details</legend>
      <div className="field"><label htmlFor="contact-name">Name</label><Input id="contact-name" name="name" autoComplete="name" maxLength={120} required aria-invalid={!!fieldErrors.name} aria-describedby={fieldErrors.name?"name-error":undefined}/>{fieldErrors.name?<p className="form-error" id="name-error">{fieldErrors.name}</p>:null}</div>
      <div className="field"><label htmlFor="contact-email">Work email</label><Input id="contact-email" name="email" type="email" autoComplete="email" maxLength={254} required aria-invalid={!!fieldErrors.email}/>{fieldErrors.email?<p className="form-error">{fieldErrors.email}</p>:null}</div>
      <div className="field"><label htmlFor="contact-website">Company homepage</label><Input id="contact-website" name="websiteUrl" type="url" value={website} onChange={event=>setWebsite(event.target.value)} placeholder="https://yourcompany.com" autoComplete="url" required maxLength={2048} aria-invalid={!!fieldErrors.websiteUrl} aria-describedby="website-help"/><p className="field-help" id="website-help">Use the HTTPS homepage only, without a page path. Remove the audit reference if you want to discuss a different website.</p>{fieldErrors.websiteUrl?<p className="form-error">{fieldErrors.websiteUrl}</p>:null}</div>
      <div className="field"><label htmlFor="contact-challenge">What are you trying to improve?</label><Textarea id="contact-challenge" name="challenge" rows={4} maxLength={2000} required aria-invalid={!!fieldErrors.challenge}/>{fieldErrors.challenge?<p className="form-error">{fieldErrors.challenge}</p>:null}</div>
      <div className="consent-field"><Checkbox id="contact-consent" checked={accepted} onCheckedChange={value=>setAccepted(value===true)} disabled={!ready||busy} required/><label htmlFor="contact-consent">{inquiryConsent.text} <a href="/privacy">Data handling details</a></label></div>
      <Button type="submit" className="primary-cta" disabled={!ready||busy||!accepted}>{busy?"Saving inquiry…":ready?"Send pilot inquiry":"Intake not open yet"}</Button>
    </fieldset>
    <div ref={status} tabIndex={-1} role="alert" className="form-error">{error}</div>
    <p className="field-help">No payment or automatic subscription. We agree on scope, timing, and terms before an engagement starts.</p>
  </form>;
}
