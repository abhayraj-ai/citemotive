"use client";
import { useCallback,useEffect,useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs,TabsList,TabsTrigger,TabsContent } from "@/components/ui/tabs";
import { ObservationForm,OutcomeForm,ProposalForm,Field,Choice,Correction,text,instant,localTime,type Observation,type Outcome,type QuestionSet } from "./evidence-forms";
import type { ImprovementInput } from "@/lib/evidence-contract";

type Reply<T>={data:T;page?:{nextCursor:string|null}};
type Api=<T>(path:string,options?:RequestInit)=>Promise<Reply<T>>;
type Run=(work:()=>Promise<void>,success?:string)=>Promise<void>;
type Revision=ImprovementInput&{id:string;revision:number;state:string;createdAt:string};
type Improvement={id:string;slot:number;version:number;currentRevision:Revision};
type Proof={id:string;revisionId:string;customerApprover?:string;approvedAt?:string;approvalId?:string;publishedAt?:string;evidenceReference:string;supersededBy:string|null;correctionReason:string|null};
type Props={pilot:{id:string;version:number;status:string};sets:QuestionSet[];api:Api;run:Run;busy:boolean;onSaved:()=>Promise<void>};
const empty=<T,>():Reply<T[]>=>({data:[],page:{nextCursor:null}});
const flag=(value:boolean|null)=>value===null?"Unknown":value?"Yes":"No";

export function OperatorEvidence({pilot,sets,api,run,busy,onSaved}:Props){
  const [observations,setObservations]=useState(empty<Observation>),[outcomes,setOutcomes]=useState(empty<Outcome>),[improvements,setImprovements]=useState<Improvement[]>([]);
  const [history,setHistory]=useState(false),[loadError,setLoadError]=useState(""),[loading,setLoading]=useState(true);
  const [observation,setObservation]=useState<Observation>(),[outcome,setOutcome]=useState<Outcome>(),[formVersion,setFormVersion]=useState(0),[selected,setSelected]=useState("");
  const pending=useRef(new Map<string,{body:string;key:string}>());
  const base=`pilots/${pilot.id}`;const closed=pilot.status!=="active",disabled=busy||loading;
  const load=useCallback(async(signal?:AbortSignal)=>{
    const [o,u,i]=await Promise.all([api<Observation[]>(`${base}/observations?history=${history}`,{signal}),api<Outcome[]>(`${base}/outcomes?history=${history}`,{signal}),api<Improvement[]>(`${base}/improvements`,{signal})]);
    if(signal?.aborted)return;setObservations(o);setOutcomes(u);setImprovements(i.data);
  },[api,base,history]);
  useEffect(()=>{const controller=new AbortController();setLoading(true);setLoadError("");load(controller.signal).catch(error=>{if(!controller.signal.aborted)setLoadError(error instanceof Error?error.message:"Evidence unavailable.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[load,pilot.version]);
  async function save(kind:string,input:unknown){
    await run(async()=>{
      const body=JSON.stringify(input),path=`${base}/${kind}`,previous=pending.current.get(path);
      if(previous&&previous.body!==body)throw new Error("A previous save is unconfirmed. Retry the unchanged details first. After a reload, review saved history before creating another record.");
      const entry=previous??{body,key:crypto.randomUUID().replaceAll("-","")};pending.current.set(path,entry);
      try{await api(path,{method:"POST",headers:{"idempotency-key":entry.key},body});}
      catch(error){if(error&&typeof error==="object"&&(("status" in error&&[400,413,415,422].includes(Number(error.status)))||("code" in error&&["INVALID_CORRECTION","PILOT_CLOSED","PILOT_NOT_ACTIVE","IMPROVEMENT_LIMIT","EVIDENCE_CHANGED"].includes(String(error.code)))))pending.current.delete(path);throw error;}
      pending.current.delete(path);setObservation(undefined);setOutcome(undefined);setFormVersion(v=>v+1);await onSaved();
    },"Evidence saved. No model was queried, customer contacted, or website changed.");
  }
  const change=improvements.find(i=>i.id===selected);
  return <section className="operator-evidence"><h3>Delivery evidence</h3><p>Record what was actually observed or externally approved. These actions never query an AI service or publish changes to a customer website.</p>
    {closed?<p className="evidence-notice">Closed pilot: select an existing current record to append a correction.</p>:null}
    <p role="status">{loading?"Loading evidence…":loadError}</p>
    {loadError?<Button variant="outline" disabled={busy} onClick={()=>run(async()=>{await load();setLoadError("");},"Evidence refreshed.")}>Retry evidence load</Button>:null}
    <div className="consent-field"><Checkbox id={`evidence-history-${pilot.id}`} checked={history} disabled={busy} onCheckedChange={v=>setHistory(v===true)}/><label htmlFor={`evidence-history-${pilot.id}`}>Include superseded observations and outcomes</label></div>
    <Tabs defaultValue="observations"><TabsList className="evidence-tabs"><TabsTrigger value="observations">Observations</TabsTrigger><TabsTrigger value="improvements">Page changes</TabsTrigger><TabsTrigger value="outcomes">Outcomes</TabsTrigger></TabsList>
      <TabsContent value="observations">
        {!loading&&!observations.data.length?<p>No observations saved.</p>:null}
        {observations.data.map(o=><details className="evidence-record" key={o.id}><summary>{o.platform} · {o.observedAt} · {o.runStatus}{o.supersededBy?" · Superseded":""}</summary><p>Question revision {o.questionSetRevision}: {o.promptText}</p><p>Mentioned: {flag(o.mentioned)} · Recommended: {flag(o.recommended)} · Cited: {flag(o.cited)}</p><p>Model: {o.model??"Unknown"} · {o.collectionMethod} · Search: {o.searchMode} · {o.language} / {o.market}</p><p>Private source: {o.sourceReference}</p>{o.failureReason?<p>Failure: {o.failureReason}</p>:null}<pre>{o.responsePurgedAt?"Raw response and citations purged under retention policy.":o.responseAvailability==="expired_pending_purge"?"Raw response and citations have expired and are unavailable. Physical cleanup is pending.":o.responseText??"Raw response not recorded."}</pre><ul>{o.citations.map((c,i)=><li key={i}>{c.label?`${c.label}: `:""}{c.url}</li>)}</ul>{o.correctionReason?<p>Correction: {o.correctionReason}</p>:null}{!o.supersededBy?<Button variant="outline" disabled={disabled} onClick={()=>setObservation(o)}>Correct this observation</Button>:null}</details>)}
        {observations.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Observation[]>(`${base}/observations?history=${history}&cursor=${observations.page!.nextCursor}`);setObservations(old=>({...next,data:[...old.data,...next.data]}));},"")}>Load older observations</Button>:null}
        {!closed||observation?<details key={`observation-panel:${observation?.id??"new"}`} open={!!observation}><summary>{observation?"Correct observation":"Record observation"}</summary><ObservationForm key={`${formVersion}:${observation?.id??"new"}`} busy={disabled} sets={sets} existing={observation} onSave={input=>save("observations",input)}/>{observation?<Button variant="ghost" disabled={busy} onClick={()=>setObservation(undefined)}>Cancel correction</Button>:null}</details>:null}
      </TabsContent>
      <TabsContent value="improvements"><p>{improvements.length} of 3 improvement slots used. Each revised proposal needs its own approval.</p>
        {improvements.map(i=><button className="evidence-change" key={i.id} disabled={disabled} aria-pressed={selected===i.id} onClick={()=>setSelected(i.id)}><strong>Change {i.slot} · revision {i.currentRevision.revision}</strong><span>{i.currentRevision.pageUrl}</span><span>{i.currentRevision.state}</span></button>)}
        {!closed&&improvements.length<3?<details><summary>Propose a page improvement</summary><ProposalForm key={formVersion} busy={disabled} onSave={input=>save("improvements",input)}/></details>:null}
        {change?<ImprovementDetail key={change.id} change={change} base={base} closed={closed} busy={disabled} api={api} run={run} onSaved={onSaved}/>:null}
      </TabsContent>
      <TabsContent value="outcomes"><p>These are sourced measurements, not proof that Citemotive caused a change. Unknown is different from measured zero.</p>
        {!loading&&!outcomes.data.length?<p>No outcome measurements saved.</p>:null}
        {outcomes.data.map(o=><details className="evidence-record" key={o.id}><summary>{o.metric==="ai_referral_visits"?"AI-referral visits":"Qualified leads"}: {o.value===null?"Unknown":o.value}{o.supersededBy?" · Superseded":""}</summary><p>{o.periodStart} → {o.periodEnd} (exclusive)</p><p>Source: {o.sourceReference}</p><p>Method: {o.method}</p><p>Definition: {o.definition}</p><p>Limitations: {o.limitations||"None recorded"}</p>{o.missingReason?<p>Missing: {o.missingReason}</p>:null}{o.correctionReason?<p>Correction: {o.correctionReason}</p>:null}{!o.supersededBy?<Button variant="outline" disabled={disabled} onClick={()=>setOutcome(o)}>Correct this outcome</Button>:null}</details>)}
        {outcomes.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Outcome[]>(`${base}/outcomes?history=${history}&cursor=${outcomes.page!.nextCursor}`);setOutcomes(old=>({...next,data:[...old.data,...next.data]}));},"")}>Load older outcomes</Button>:null}
        {!closed||outcome?<details key={`outcome-panel:${outcome?.id??"new"}`} open={!!outcome}><summary>{outcome?"Correct outcome":"Record outcome"}</summary><OutcomeForm key={`${formVersion}:${outcome?.id??"new"}`} busy={disabled} existing={outcome} onSave={input=>save("outcomes",input)}/>{outcome?<Button variant="ghost" disabled={busy} onClick={()=>setOutcome(undefined)}>Cancel correction</Button>:null}</details>:null}
      </TabsContent>
    </Tabs>
  </section>;
}

function ImprovementDetail({change,base,closed,busy,api,run,onSaved}:{change:Improvement;base:string;closed:boolean;busy:boolean;api:Api;run:Run;onSaved:()=>Promise<void>}){
  const [revisions,setRevisions]=useState(empty<Revision>),[revisionId,setRevisionId]=useState(change.currentRevision.id),[approvals,setApprovals]=useState(empty<Proof>),[publications,setPublications]=useState(empty<Proof>),[error,setError]=useState(""),[loading,setLoading]=useState(true);
  const [correction,setCorrection]=useState<{kind:"approve"|"publish";proof:Proof}>();
  const revision=revisions.data.find(r=>r.id===revisionId);
  const query=`${base}/improvements`;
  useEffect(()=>{const controller=new AbortController();setLoading(true);setError("");Promise.all([api<Revision[]>(`${query}?view=revisions&changeId=${change.id}`,{signal:controller.signal}),api<Proof[]>(`${query}?view=approvals&revisionId=${revisionId}`,{signal:controller.signal}),api<Proof[]>(`${query}?view=publications&revisionId=${revisionId}`,{signal:controller.signal})]).then(([r,a,p])=>{if(!controller.signal.aborted){setRevisions(r);setApprovals(a);setPublications(p);}}).catch(e=>{if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Evidence unavailable.");}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[api,query,change.id,change.version,revisionId]);
  const disabled=busy||loading||!!error;
  async function mutate(input:unknown){await run(async()=>{await api(`${query}/${change.id}`,{method:"PATCH",headers:{"if-match":`"v${change.version}"`},body:JSON.stringify(input)});setCorrection(undefined);await onSaved();},"Evidence recorded for this exact proposal revision. The customer's website was not changed.");}
  const ordinary=!closed&&revisionId===change.currentRevision.id;
  return <section className="evidence-record"><h4>Change {change.slot} history</h4><p role="status">{loading?"Loading revision evidence…":error}</p>
    {revisions.data.map(r=><Button key={r.id} variant={r.id===revisionId?"default":"outline"} disabled={busy||loading} onClick={()=>{setRevisionId(r.id);setCorrection(undefined);}}>Revision {r.revision} · {r.state}</Button>)}
    {revisions.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Revision[]>(`${query}?view=revisions&changeId=${change.id}&cursor=${revisions.page!.nextCursor}`);setRevisions(old=>({...next,data:[...old.data,...next.data]}));},"")}>Older revisions</Button>:null}
    {revision?<><p>{revision.pageUrl}</p><p>{revision.rationale}</p><pre>{revision.proposedChange}</pre></>:null}
    {!closed?<details><summary>Revise the current proposal</summary><p>A new version starts unapproved. Existing approval and publication records stay attached to their original version.</p><ProposalForm key={change.currentRevision.id} existing={change.currentRevision} busy={disabled} onSave={input=>mutate({action:"revise",...(input as ImprovementInput)})}/></details>:null}
    <h4>External customer approvals</h4>{!approvals.data.length&&!loading?<p>No approval recorded for this revision.</p>:null}
    {approvals.data.map(p=><div className="evidence-record" key={p.id}><p>{p.customerApprover} · {p.approvedAt}{p.supersededBy?" · Superseded":""}</p><p>{p.evidenceReference}</p>{p.correctionReason?<p>Correction: {p.correctionReason}</p>:null}{!p.supersededBy?<Button variant="outline" disabled={disabled} onClick={()=>setCorrection({kind:"approve",proof:p})}>Correct approval evidence</Button>:null}</div>)}
    {approvals.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Proof[]>(`${query}?view=approvals&revisionId=${revisionId}&cursor=${approvals.page!.nextCursor}`);setApprovals(old=>({...next,data:[...old.data,...next.data]}));},"")}>Older approvals</Button>:null}
    <h4>Publication records</h4><p>A record is not a publish action. Correcting approval evidence leaves old publication history intact, but its derived status is no longer “published” until it references valid matching approval.</p>
    {!publications.data.length&&!loading?<p>No publication recorded for this revision.</p>:null}{publications.data.map(p=><div className="evidence-record" key={p.id}><p>{p.publishedAt}{p.supersededBy?" · Superseded":""}</p><p>{p.evidenceReference}</p><p>Approval: <code>{p.approvalId}</code></p>{p.correctionReason?<p>Correction: {p.correctionReason}</p>:null}{!p.supersededBy?<Button variant="outline" disabled={disabled} onClick={()=>setCorrection({kind:"publish",proof:p})}>Correct publication evidence</Button>:null}</div>)}
    {publications.page?.nextCursor?<Button variant="outline" disabled={disabled} onClick={()=>run(async()=>{const next=await api<Proof[]>(`${query}?view=publications&revisionId=${revisionId}&cursor=${publications.page!.nextCursor}`);setPublications(old=>({...next,data:[...old.data,...next.data]}));},"")}>Older publications</Button>:null}
    {ordinary||correction?<details key={correction?.proof.id??revisionId} open={!!correction}><summary>{correction?"Correct external evidence":"Record external approval or publication"}</summary><ProofForm key={`${change.version}:${revisionId}:${correction?.proof.id??"new"}`} revisionId={revisionId} busy={disabled} approvals={approvals.data.filter(p=>!p.supersededBy)} correction={correction} onSave={mutate}/>{correction?<Button variant="ghost" disabled={busy} onClick={()=>setCorrection(undefined)}>Cancel correction</Button>:null}</details>:null}
  </section>;
}

function ProofForm({revisionId,busy,approvals,correction,onSave}:{revisionId:string;busy:boolean;approvals:Proof[];correction?:{kind:"approve"|"publish";proof:Proof};onSave:(body:unknown)=>Promise<void>}){
  const [action,setAction]=useState(correction?.kind??"approve"),[approvalId,setApprovalId]=useState(correction?.proof.approvalId??"");
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();const d=new FormData(e.currentTarget);void onSave({action,revisionId,evidenceReference:text(d,"evidenceReference"),...(action==="approve"?{customerApprover:text(d,"customerApprover"),approvedAt:instant(d,"time")}:{approvalId,publishedAt:instant(d,"time")}),...(correction?{supersedesId:correction.proof.id,correctionReason:text(d,"correctionReason")}: {})});}
  return <form onSubmit={submit}><fieldset disabled={busy}><p>Only record evidence already obtained outside Citemotive. Saving this form does not obtain customer consent or publish a page.</p><Correction id={correction?.proof.id}/><Choice name="action" label="Evidence type" value={action} onChange={v=>setAction(v as typeof action)} disabled={busy||!!correction} options={[{value:"approve",label:"Customer approval"},{value:"publish",label:"Publication evidence"}]}/>
    {action==="approve"?<Field name="customerApprover" label="External customer approver" maxLength={240} value={correction?.proof.customerApprover}/>:<Choice name="approvalId" label="Matching current approval for this revision" value={approvalId} onChange={setApprovalId} disabled={busy} options={approvals.map(p=>({value:p.id,label:`${p.customerApprover} · ${p.approvedAt}`}))}/>}
    <Field name="time" label={action==="approve"?"Approved at (your local time)":"Published at (your local time)"} type="datetime-local" value={localTime(correction?.proof.approvedAt??correction?.proof.publishedAt)}/><Field name="evidenceReference" label="Private evidence reference" value={correction?.proof.evidenceReference}/><Button disabled={busy||(action==="publish"&&!approvals.some(p=>p.id===approvalId))}>Record {correction?"correction":"evidence"}</Button>
  </fieldset></form>;
}
