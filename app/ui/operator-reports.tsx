"use client";
import { useCallback,useEffect,useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CustomerReportView } from "./customer-report";
import { OperatorShares } from "./operator-shares";
import { Field,Choice,text,instant,type Observation,type Outcome } from "./evidence-forms";
import type { CustomerReport } from "@/lib/report-projection";
import { evidenceStatusLabel,type EvidenceAvailability } from "@/lib/report-evidence-status";
import { mergeReportRows,refreshReportRows,unverifiedSelections,definitiveReportFailure } from "@/lib/report-draft";

type Reply<T>={data:T;page?:{nextCursor:string|null}};
type Api=<T>(path:string,options?:RequestInit)=>Promise<Reply<T>>;
type Run=(work:()=>Promise<void>,success?:string)=>Promise<void>;
type Summary={id:string;kind:string;periodStart:string;periodEnd:string;createdAt:string;correctedBy:string|null;activeShareCount:number};
type Detail={id:string;snapshotVersion:number;contentDigest:string;correctsReportId:string|null;correctedBy:string|null;snapshot:CustomerReport;privateEvidenceManifest:unknown;sourceAvailability:EvidenceAvailability};
type Revision={id:string;revision:number;pageUrl:string;state:string;slot:number;changeId:string};
type Improvement={id:string;slot:number;currentRevision:Revision};
type Audit={id:string;checkedAt:string;expiresAt:string;checkVersion:string;findings:{id:string;label:string;category:string;status:string;evidence:string;action:string}[]};
const empty=<T,>():Reply<T[]>=>({data:[],page:{nextCursor:null}});

export function OperatorReports({pilot,api,run,busy,onSaved,reportBase="/reports"}:{reportBase?:"/reports"|"/demo/reports";pilot:{id:string;version:number;status:string};api:Api;run:Run;busy:boolean;onSaved:()=>Promise<void>}){
  const base=`pilots/${pilot.id}`;
  const [reports,setReports]=useState(empty<Summary>),[observations,setObservations]=useState(empty<Observation>),[outcomes,setOutcomes]=useState(empty<Outcome>),[revisions,setRevisions]=useState<Revision[]>([]);
  const [selected,setSelected]=useState<Detail|null>(null),[phases,setPhases]=useState<Record<string,string>>({}),[changeIds,setChangeIds]=useState<string[]>([]),[outcomeIds,setOutcomeIds]=useState<string[]>([]);
  const [kind,setKind]=useState("weekly"),[correction,setCorrection]=useState("none"),[loading,setLoading]=useState(true),[error,setError]=useState(""),[formVersion,setFormVersion]=useState(0);
  const [improvements,setImprovements]=useState<Improvement[]>([]),[history,setHistory]=useState<Record<string,{nextCursor:string|null}>>({});
  const [audit,setAudit]=useState<Audit|null>(null),[auditSelection,setAuditSelection]=useState<{auditId:string;findingIds:string[]}|null>(null);
  const [verified,setVerified]=useState({observations:[] as string[],outcomes:[] as string[],revisions:[] as string[]});
  const [reviewRequired,setReviewRequired]=useState(false),[pendingView,setPendingView]=useState(false),[reconciled,setReconciled]=useState(false),[lastSaved,setLastSaved]=useState<string|null>(null);
  const pending=useRef<{body:string;key:string}|null>(null);
  const selections=useRef({observations:[] as string[],outcomes:outcomeIds,revisions:changeIds});
  selections.current={observations:Object.entries(phases).filter(([,phase])=>phase!=="exclude").map(([id])=>id),outcomes:outcomeIds,revisions:changeIds};
  const load=useCallback(async(signal?:AbortSignal)=>{
    const [r,o,u,i,p]=await Promise.all([api<Summary[]>(base+"/reports",{signal}),api<Observation[]>(base+"/observations",{signal}),api<Outcome[]>(base+"/outcomes",{signal}),api<Improvement[]>(base+"/improvements",{signal}),api<{reportableAudit:Audit|null}>(base,{signal})]);
    if(signal?.aborted)return;
    const chosen=selections.current,nextRevisions=i.data.map(change=>({...change.currentRevision,slot:change.slot,changeId:change.id}));
    setReports(r);setObservations(old=>({...o,data:refreshReportRows(old.data,o.data,chosen.observations)}));setOutcomes(old=>({...u,data:refreshReportRows(old.data,u.data,chosen.outcomes)}));setRevisions(old=>refreshReportRows(old,nextRevisions,chosen.revisions));
    setImprovements(i.data);setHistory({});setAudit(p.data.reportableAudit);setVerified({observations:o.data.map(v=>v.id),outcomes:u.data.map(v=>v.id),revisions:nextRevisions.map(v=>v.id)});setReviewRequired(true);
  },[api,base]);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError("");load(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Reports unavailable.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[load,pilot.version]);
  const disabled=busy||loading||!!error;
  const editDisabled=disabled||pendingView;
  const chosen=selections.current;
  const unresolved=[...unverifiedSelections(chosen.observations,verified.observations).map(id=>`Observation ${id}`),...unverifiedSelections(outcomeIds,verified.outcomes).map(id=>`Outcome ${id}`),...unverifiedSelections(changeIds,verified.revisions).map(id=>`Page revision ${id}`)];
  const auditInvalid=!!auditSelection&&(auditSelection.auditId!==audit?.id||auditSelection.findingIds.some(id=>!audit?.findings.some(f=>f.id===id)));
  const correctionInvalid=correction!=="none"&&!reports.data.some(r=>r.id===correction&&!r.correctedBy);
  const hasSelections=chosen.observations.length+outcomeIds.length+changeIds.length>0||!!auditSelection||correction!=="none";
  function toggle(ids:string[],id:string,checked:boolean){return checked?[...new Set([...ids,id])]:ids.filter(v=>v!==id);}
  async function saveAttempt(attempt:{body:string;key:string}){
    let saved:Reply<{id:string}>;
    try{saved=await api(base+"/reports",{method:"POST",headers:{"idempotency-key":attempt.key},body:attempt.body});}
    catch(e){if(definitiveReportFailure(e)){pending.current=null;setPendingView(false);}throw e;}
    pending.current=null;setPendingView(false);setLastSaved(saved.data.id);setPhases({});setChangeIds([]);setOutcomeIds([]);setAuditSelection(null);setFormVersion(v=>v+1);setCorrection("none");setReviewRequired(false);await onSaved();setSelected((await api<Detail>(base+`/reports/${saved.data.id}`)).data);
  }
  async function loadRevisions(change:Improvement){
    const cursor=history[change.id]?.nextCursor;
    const next=await api<Revision[]>(base+`/improvements?view=revisions&changeId=${change.id}${cursor?`&cursor=${encodeURIComponent(cursor)}`:""}`);
    const rows=next.data.map(r=>({...r,slot:change.slot,changeId:change.id}));
    setRevisions(old=>mergeReportRows(old,rows));setVerified(old=>({...old,revisions:[...new Set([...old.revisions,...rows.map(r=>r.id)])]}));setHistory(old=>({...old,[change.id]:{nextCursor:next.page?.nextCursor??null}}));
  }
  async function create(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const d=new FormData(e.currentTarget);
    await run(async()=>{
      if(unresolved.length||auditInvalid||correctionInvalid||(reviewRequired&&hasSelections))throw new Error("Review refreshed evidence and resolve unavailable selections before saving.");
      const payload={kind,periodStart:instant(d,"periodStart"),periodEnd:instant(d,"periodEnd"),summary:text(d,"summary"),limitations:text(d,"limitations"),baselineObservationIds:Object.entries(phases).filter(([,phase])=>phase==="baseline").map(([id])=>id),followupObservationIds:Object.entries(phases).filter(([,phase])=>phase==="followup").map(([id])=>id),improvementRevisionIds:changeIds,outcomes:outcomeIds.map(id=>({id,sourceLabel:text(d,`source-${id}`)})),auditFindings:auditSelection?[auditSelection]:[],...(correction==="none"?{}:{correctsReportId:correction})};
      const body=JSON.stringify(payload);if(pending.current&&pending.current.body!==body)throw new Error("A previous report save is unconfirmed. Retry its unchanged selection first, or reconcile the report list after a reload.");
      pending.current??={body,key:crypto.randomUUID().replaceAll("-","")};
      setPendingView(true);setReconciled(false);await saveAttempt(pending.current);
    },"Immutable report saved for review. No access link was issued or sent.");
  }
  return <section className="operator-reports"><h3>Reports</h3><p>Freeze selected evidence, then review the exact customer view. Normal reports must be saved before closing the pilot; a closed pilot permits corrections to existing reports only.</p><p role="status">{loading?"Loading report evidence…":error}</p>
    {error?<Button variant="outline" disabled={busy} onClick={()=>run(async()=>{await load();setError("");},"Reports refreshed.")}>Retry report load</Button>:null}
    <Button variant="outline" disabled={busy||loading} onClick={()=>run(async()=>{await load();setError("");},"Report evidence refreshed; review your selections.")}>Refresh report evidence</Button>
    <p>Unsaved drafts and retry details stay only in this open workspace. Reloading or switching pilots discards them; inspect saved reports before starting again after an uncertain save.</p>
    {lastSaved?<p role="status">Report saved: <code>{lastSaved}</code>. If its preview did not load, select it from the saved reports list.</p>:null}
    {pendingView?<section className="evidence-notice" aria-label="Unconfirmed report save"><h4>Report save not yet reconciled</h4><p>The draft is locked. Retry sends the identical saved request and key, even if the evidence list changes. No retry happens automatically.</p><Button disabled={busy||loading} onClick={()=>run(async()=>{if(pending.current)await saveAttempt(pending.current);},"Report save confirmed.")}>Retry exact report save</Button><div className="consent-field"><Checkbox id="report-reconciled" checked={reconciled} disabled={busy} onCheckedChange={v=>setReconciled(v===true)}/><label htmlFor="report-reconciled">I inspected saved reports and understand that unlocking this draft does not cancel any report already saved.</label></div><Button variant="outline" disabled={busy||!reconciled} onClick={()=>{pending.current=null;setPendingView(false);setReconciled(false);setReviewRequired(true);}}>Unlock reviewed draft without resending</Button></section>:null}
    {!loading&&!reports.data.length?<p>No reports saved yet.</p>:null}
    {reports.data.map(r=><button className="evidence-change" key={r.id} disabled={disabled} aria-pressed={selected?.id===r.id} onClick={()=>run(async()=>setSelected((await api<Detail>(base+`/reports/${r.id}`)).data),"")}><strong>{r.kind} report · {r.correctedBy?"corrected by a later report":"current snapshot"}</strong><span>{r.periodStart} → {r.periodEnd}</span><span>{r.activeShareCount} active links</span></button>)}
    {reports.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Summary[]>(base+`/reports?cursor=${reports.page!.nextCursor}`);setReports(old=>({...next,data:mergeReportRows(old.data,next.data)}));},"")}>Older reports</Button>:null}
    <details><summary>Create an immutable report</summary><p>Periods must include the selected observations and complete outcome periods. Select samples deliberately; the software will not infer a baseline or turn missing metrics into zero.</p><form key={formVersion} onSubmit={create}><fieldset disabled={editDisabled}>
      <Choice name="kind" label="Report kind" value={kind} onChange={setKind} disabled={editDisabled} options={[{value:"weekly",label:"Weekly evidence"},{value:"final",label:"Final pilot report"}]}/>
      <Choice name="correction" label="Correction of an earlier report" value={correction} onChange={setCorrection} disabled={editDisabled} options={[{value:"none",label:"New report"},...reports.data.filter(r=>!r.correctedBy).map(r=>({value:r.id,label:`${r.kind} · ${r.createdAt}`})),...(correctionInvalid?[{value:correction,label:"Previously selected report — reload older reports or choose again"}]:[])]}/>
      <div className="evidence-grid"><Field name="periodStart" label="Report period start (your local time)" type="datetime-local"/><Field name="periodEnd" label="Report period end, exclusive (your local time)" type="datetime-local"/></div><Field name="summary" label="Customer-facing summary" multiline maxLength={4000}/><Field name="limitations" label="Customer-facing limitations" multiline maxLength={4000}/>
      <h4>Manual observation samples</h4>{!observations.data.length?<p>No current observations available.</p>:observations.data.map(o=><div key={o.id} className="evidence-record"><p>{o.observedAt} · {o.platform} · {o.runStatus}</p><p>Question revision {o.questionSetRevision}: {o.promptText}</p><Choice name={`phase-${o.id}`} label="Include this run in" value={phases[o.id]??"exclude"} onChange={value=>setPhases(old=>({...old,[o.id]:value}))} disabled={editDisabled} options={[{value:"exclude",label:"Exclude"},{value:"baseline",label:"Baseline"},{value:"followup",label:"Follow-up"}]}/></div>)}
      {observations.page?.nextCursor?<Button type="button" variant="outline" onClick={()=>run(async()=>{const next=await api<Observation[]>(base+`/observations?cursor=${observations.page!.nextCursor}`);setObservations(old=>({...next,data:mergeReportRows(old.data,next.data)}));setVerified(old=>({...old,observations:[...new Set([...old.observations,...next.data.map(o=>o.id)])]}));},"")}>Older observation evidence</Button>:null}
      <h4>Page-change revisions</h4><p>Select the exact proposal version. Earlier revisions keep their own approval and publication evidence.</p>
      {[...revisions].sort((a,b)=>a.slot-b.slot||b.revision-a.revision).map(r=><div className="consent-field" key={r.id}><Checkbox id={`report-change-${r.id}`} checked={changeIds.includes(r.id)} disabled={editDisabled} onCheckedChange={v=>setChangeIds(old=>toggle(old,r.id,v===true))}/><label htmlFor={`report-change-${r.id}`}>Change {r.slot} · revision {r.revision} · {r.state} · {improvements.some(i=>i.currentRevision.id===r.id)?"current proposal":"historical revision"}<br/>{r.pageUrl}</label></div>)}
      {improvements.map(change=><Button type="button" key={change.id} variant="outline" disabled={editDisabled||(!!history[change.id]&&!history[change.id].nextCursor)} onClick={()=>run(()=>loadRevisions(change),"Revision history loaded.")}>{!history[change.id]?`Load history for change ${change.slot}`:history[change.id].nextCursor?`Older revisions for change ${change.slot}`:`All revisions loaded for change ${change.slot}`}</Button>)}
      <h4>Attached technical audit</h4>{audit?<><p>{audit.checkVersion} · checked {audit.checkedAt}. Technical checks do not measure AI recommendations or reach.</p>{audit.findings.map(f=><div className="evidence-record" key={f.id}><div className="consent-field"><Checkbox id={`report-finding-${f.id}`} checked={auditSelection?.auditId===audit.id&&auditSelection.findingIds.includes(f.id)} disabled={editDisabled||(!!auditSelection&&auditSelection.auditId!==audit.id)} onCheckedChange={v=>setAuditSelection(old=>{const findingIds=toggle(old?.auditId===audit.id?old.findingIds:[],f.id,v===true);return findingIds.length?{auditId:audit.id,findingIds}:null;})}/><label htmlFor={`report-finding-${f.id}`}>{f.label} · {f.status}</label></div><p>{f.evidence}</p><p>{f.action}</p></div>)}</>:<p>No unexpired, eligible audit is attached to this inquiry. A report can still use manual observations and outcomes.</p>}
      {auditInvalid?<p className="evidence-notice">The selected audit or findings are no longer available in the refreshed attachment. <Button type="button" variant="outline" disabled={editDisabled} onClick={()=>setAuditSelection(null)}>Remove unavailable audit selection</Button></p>:null}
      <h4>Sourced outcomes</h4>{outcomes.data.map(o=><div className="evidence-record" key={o.id}><div className="consent-field"><Checkbox id={`report-outcome-${o.id}`} checked={outcomeIds.includes(o.id)} disabled={editDisabled} onCheckedChange={v=>setOutcomeIds(old=>toggle(old,o.id,v===true))}/><label htmlFor={`report-outcome-${o.id}`}>{o.metric==="ai_referral_visits"?"AI-referral visits":"Qualified leads"}: {o.value??"Unknown"}<br/>{o.periodStart} → {o.periodEnd}</label></div>{outcomeIds.includes(o.id)?<Field name={`source-${o.id}`} label="Customer-safe source label (not the private reference)" maxLength={240}/>:null}</div>)}
      {outcomes.page?.nextCursor?<Button type="button" variant="outline" onClick={()=>run(async()=>{const next=await api<Outcome[]>(base+`/outcomes?cursor=${outcomes.page!.nextCursor}`);setOutcomes(old=>({...next,data:mergeReportRows(old.data,next.data)}));setVerified(old=>({...old,outcomes:[...new Set([...old.outcomes,...next.data.map(o=>o.id)])]}));},"")}>Older outcome evidence</Button>:null}
      {unresolved.length?<div className="evidence-notice"><p>These selected records are not verified in the refreshed pages. Load older evidence/history to find them, or remove them explicitly. They have not been silently dropped.</p><ul>{unresolved.map(label=><li key={label}><code>{label}</code></li>)}</ul><Button type="button" variant="outline" disabled={editDisabled} onClick={()=>{setPhases(old=>Object.fromEntries(Object.entries(old).filter(([id])=>verified.observations.includes(id))));setOutcomeIds(old=>old.filter(id=>verified.outcomes.includes(id)));setChangeIds(old=>old.filter(id=>verified.revisions.includes(id)));}}>Remove unverified selections</Button></div>:null}
      {correctionInvalid?<p className="evidence-notice">The selected correction target is not a current report in this page. Load older reports or select another current target.</p>:null}
      {reviewRequired&&hasSelections?<div className="consent-field"><Checkbox id="report-reviewed-refresh" checked={false} disabled={editDisabled} onCheckedChange={v=>{if(v===true)setReviewRequired(false);}}/><label htmlFor="report-reviewed-refresh">I reviewed the refreshed evidence, exact revisions and customer-safe source labels.</label></div>:null}
      <Button disabled={editDisabled||!!unresolved.length||auditInvalid||correctionInvalid||(reviewRequired&&hasSelections)||(pilot.status!=="active"&&correction==="none")}>Save report for review</Button>
    </fieldset></form></details>
{selected?<section className="report-review"><h3>Exact customer view</h3><p>Only an explicitly issued access link can authorize customer access. No link is sent automatically.</p>{selected.correctedBy?<p className="evidence-notice">A later report corrects this snapshot. Existing links are not silently redirected. Revoke old links separately if they should no longer be shared.</p>:null}<CustomerReportView report={selected.snapshot}/><OperatorShares reportBase={reportBase} key={selected.id} pilotId={pilot.id} report={selected} api={api} run={run} busy={busy} onChanged={onSaved}/><details><summary>Private evidence status — excluded from the customer view</summary><p>Checked {selected.sourceAvailability.checkedAt}. These checks describe the source records now; they do not rewrite the saved report or verify its source digests. An open retention window does not mean raw evidence was recorded.</p><Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{try{setSelected((await api<Detail>(base+`/reports/${selected.id}`)).data);}catch(e){setSelected(null);throw e;}},"Evidence status refreshed.")}>Refresh evidence status</Button>{selected.sourceAvailability.sources.length?<ul>{selected.sourceAvailability.sources.map(s=><li className="evidence-record" key={`${s.kind}-${s.id}-${s.findingId??""}`}><strong>{s.kind.replaceAll("_"," ")} · {evidenceStatusLabel(s)}</strong><p><code>{s.id}{s.findingId?` / ${s.findingId}`:""}</code></p></li>)}</ul>:<p>This report has no selected source records.</p>}<details><summary>Frozen evidence manifest</summary><p>Content digest: <code>{selected.contentDigest}</code></p><pre>{JSON.stringify(selected.privateEvidenceManifest,null,2)}</pre></details></details></section>:null}
  </section>;
}
