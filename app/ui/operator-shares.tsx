"use client";
import { useEffect,useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
type Reply<T>={data:T;page?:{nextCursor:string|null}};
type Share={shareId:string;createdAt:string;expiresAt:string;revokedAt:string|null};
type Issued={shareId:string;reportId:string;expiresAt:string;accessToken:string};
export function OperatorShares({pilotId,report,api,run,busy,onChanged,reportBase="/reports"}:{reportBase?:"/reports"|"/demo/reports";pilotId:string;report:{id:string;snapshotVersion:number;contentDigest:string};api:<T>(path:string,options?:RequestInit)=>Promise<Reply<T>>;run:(work:()=>Promise<void>,success?:string)=>Promise<void>;busy:boolean;onChanged:()=>Promise<void>}){
  const base=`pilots/${pilotId}/reports/${report.id}/shares`;
  const [list,setList]=useState<Reply<Share[]>>({data:[]}),[reviewed,setReviewed]=useState(false),[issued,setIssued]=useState<Issued|null>(null),[uncertain,setUncertain]=useState(false),[error,setError]=useState("");
  useEffect(()=>{const c=new AbortController();api<Share[]>(base,{signal:c.signal}).then(r=>{if(!c.signal.aborted)setList(r);}).catch(()=>{if(!c.signal.aborted)setError("Link metadata could not be loaded. Refresh before issuing a link.");});return()=>c.abort();},[base,api]);
  async function refresh(){setList(await api<Share[]>(base));setError("");}
  async function issue(){
    await run(async()=>{
      setIssued(null);setReviewed(false);
      try{setIssued((await api<Issued>(base,{method:"POST",body:JSON.stringify({reviewed:true,snapshotVersion:report.snapshotVersion,contentDigest:report.contentDigest})})).data);}
      catch(e){if(!(e&&typeof e==="object"&&(("status" in e&&Number(e.status)<500)||("code" in e&&e.code==="REPORT_ACCESS_NOT_READY"))))setUncertain(true);throw e;}
      await refresh();await onChanged();
    },"Link created, not sent. Copy it now; its token cannot be recovered later.");
  }
  return <section className="report-sharing"><h4>Confidential access links</h4><p>Anyone holding a link can read this exact report for up to seven days, unless revoked or the report is removed sooner. A forwarded link works too. This does not verify the recipient’s identity. Creating a link does not send it.</p>
    <p role="status">{error}</p>
    <div className="consent-field"><Checkbox id={`review-${report.id}`} checked={reviewed} disabled={busy||uncertain||!!error} onCheckedChange={v=>setReviewed(v===true)}/><label htmlFor={`review-${report.id}`}>I reviewed the exact customer view above, including all free-text fields, and confirm it is appropriate to share.</label></div>
    <Button disabled={busy||!reviewed||uncertain||!!error} onClick={issue}>Create seven-day access link</Button>
    {issued?<div className="evidence-notice"><label htmlFor="issued-report-link">One-time link · expires {issued.expiresAt}</label><Textarea id="issued-report-link" readOnly value={`${window.location.origin}${reportBase}/${issued.reportId}#token=${issued.accessToken}`} aria-describedby="link-warning"/><p id="link-warning">Treat this link as confidential. It disappears when you leave this review. Revoking it cannot retract copies already viewed or saved.</p><Button variant="outline" disabled={busy} onClick={()=>setIssued(null)}>Hide link</Button></div>:null}
    {uncertain?<div className="evidence-notice"><p>Link creation was not confirmed. Do not retry automatically. Refresh this list, revoke any uncertain new links, and then confirm reconciliation.</p><Button variant="outline" disabled={busy||!!error} onClick={()=>setUncertain(false)}>I reviewed the link list and revoked uncertain links</Button></div>:null}
    <Button variant="outline" disabled={busy} onClick={()=>run(refresh,"Link metadata refreshed; plaintext tokens are never retrieved.")}>Refresh link metadata</Button>
    {!list.data.length?<p>No links in this list.</p>:list.data.map(s=><div key={s.shareId} className="evidence-record"><p>Link <code>{s.shareId}</code><br/>Created {s.createdAt}<br/>Expires {s.expiresAt}<br/>{s.revokedAt?`Revoked ${s.revokedAt}`:"Not revoked (expiry and retention still apply)"}</p><Button variant="outline" disabled={busy||!!s.revokedAt} onClick={()=>run(async()=>{await api(base+`/${s.shareId}`,{method:"DELETE"});if(issued?.shareId===s.shareId)setIssued(null);await refresh();await onChanged();},"Link revoked. Its sessions will be denied on their next read; previously saved copies cannot be recalled.")}>Revoke this link</Button></div>)}
    {list.page?.nextCursor?<Button variant="outline" disabled={busy} onClick={()=>run(async()=>{const next=await api<Share[]>(base+`?cursor=${list.page!.nextCursor}`);setList(old=>({...next,data:[...old.data,...next.data]}));},"")}>Older access links</Button>:null}
  </section>;
}
