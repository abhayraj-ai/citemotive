"use client";
import { useCallback,useEffect,useRef,useState,type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs,TabsList,TabsTrigger,TabsContent } from "@/components/ui/tabs";
import { AlertDialog,AlertDialogTrigger,AlertDialogContent,AlertDialogHeader,AlertDialogTitle,AlertDialogDescription,AlertDialogFooter,AlertDialogCancel,AlertDialogAction } from "@/components/ui/alert-dialog";
import { OperatorEvidence } from "./operator-evidence";
import { OperatorReports } from "./operator-reports";

type Inquiry={id:string;name:string;websiteUrl:string;status:string;version:number;email?:string;challenge?:string;notes?:{id:string;note:string}[]};
type Pilot={id:string;customerName:string;websiteUrl:string;scopeSummary:string;status:string;version:number;questionSetVersion:number;activeAgreementId:string|null;currentQuestionSetId:string|null};
type Question={questionId:string;text:string;intent:string;language:string;market:string;researchNotes:string};
type QuestionSet={id:string;revision:number;agreementStatus:string;questions:Question[]};
type Reply<T>={data:T;page?:{nextCursor:string|null};error?:{code:string;message:string;fieldErrors?:{field:string;message:string}[]}};
type Mutation=(path:string,method:string,body:unknown,headers?:Record<string,string>)=>Promise<void>;
class WorkspaceError extends Error {status:number;code?:string;constructor(status:number,message:string,code?:string){super(message);this.status=status;this.code=code;}}
function randomKey(){return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,"0")).join("");}
function values(event:FormEvent<HTMLFormElement>){event.preventDefault();return new FormData(event.currentTarget);}
function field(data:FormData,key:string){return String(data.get(key)??"").trim();}

export function OperatorWorkspace({mode="live"}:{mode?:"live"|"demo"}){
  const apiBase=mode==="demo"?"/api/demo/workspace":"/api/v1/operator";
  const [inquiries,setInquiries]=useState<Inquiry[]>([]),[pilots,setPilots]=useState<Pilot[]>([]);
  const [inquiry,setInquiry]=useState<Inquiry|null>(null),[pilot,setPilot]=useState<Pilot|null>(null),[sets,setSets]=useState<QuestionSet[]>([]);
  const [busy,setBusy]=useState(true),[message,setMessage]=useState("Loading workspace…"),[tab,setTab]=useState("inquiries");
  const [inquiryCursor,setInquiryCursor]=useState<string|null>(null),[pilotCursor,setPilotCursor]=useState<string|null>(null);
  const csrf=useRef("");const locked=useRef(false);const uncertain=useRef<{body:string;key:string}|null>(null);
  const api=useCallback(async<T,>(path:string,options:RequestInit={}):Promise<Reply<T>>=>{
    const response=await fetch(`${apiBase}/${path}`,{...options,signal:options.signal??AbortSignal.timeout(25000),cache:"no-store",headers:{"content-type":"application/json","x-csrf-token":csrf.current,...options.headers}});
    const result=(response.status===204?{data:null}:await response.json()) as Reply<T>;
    if(!response.ok){const details=result.error?.fieldErrors?.map(item=>`${item.field||"Record"}: ${item.message}`).join(" ");throw new WorkspaceError(response.status,[result.error?.message??"The operation could not be confirmed. Refresh the record before another change.",details].filter(Boolean).join(" "),result.error?.code);}
    return result;
  },[apiBase]);
  const refresh=useCallback(async(signal?:AbortSignal)=>{
    const me=await api<{csrfToken:string}>("me",{signal});csrf.current=me.data.csrfToken;
    const [i,p]=await Promise.all([api<Inquiry[]>("inquiries",{signal}),api<Pilot[]>("pilots",{signal})]);
    if(signal?.aborted)return;
    setInquiries(i.data);setPilots(p.data);setInquiryCursor(i.page?.nextCursor??null);setPilotCursor(p.page?.nextCursor??null);
  },[api]);
  useEffect(()=>{let active=true;const controller=new AbortController();refresh(controller.signal).then(()=>{if(active)setMessage("");}).catch(err=>{if(active)setMessage(err instanceof Error?err.message:"Workspace unavailable.");}).finally(()=>{if(active)setBusy(false);});return()=>{active=false;controller.abort();};},[refresh]);
  async function action(work:()=>Promise<void>,success="Saved. No email, payment, or website publication was performed."){
    if(locked.current)return;locked.current=true;setBusy(true);setMessage("");
    try{await work();setMessage(success);}catch(err){setMessage(err instanceof Error?err.message:"Could not confirm the result. Refresh before making another change.");}finally{locked.current=false;setBusy(false);}
  }
  async function openPilot(id:string){
    const [p,q]=await Promise.all([api<Pilot>(`pilots/${id}`),api<QuestionSet[]>(`pilots/${id}/question-sets`)]);
    setPilot(p.data);setSets(q.data);setInquiry(null);setTab("pilots");
  }
  const mutate:Mutation=async(path,method,body,headers={})=>{
    await api(path,{method,headers,body:JSON.stringify(body)});await refresh();
    if(pilot)await openPilot(pilot.id);
    if(inquiry)setInquiry((await api<Inquiry>(`inquiries/${inquiry.id}`)).data);
  };
  async function create(event:FormEvent<HTMLFormElement>){
    const data=values(event);if(!inquiry)return;
    const body=JSON.stringify({inquiryId:inquiry.id,customerName:field(data,"customerName"),websiteUrl:field(data,"websiteUrl"),scopeSummary:field(data,"scopeSummary")});
    await action(async()=>{
      if(uncertain.current&&uncertain.current.body!==body)throw new Error("A previous create may still be processing. Retry its unchanged details or reconcile the pilot list before creating another engagement.");
      uncertain.current??={body,key:randomKey()};
      let p:Reply<Pilot>;
      try{p=await api<Pilot>("pilots",{method:"POST",headers:{"idempotency-key":uncertain.current.key},body});}
      catch(error){if(error instanceof WorkspaceError&&[400,413,415,422].includes(error.status))uncertain.current=null;throw error;}
      uncertain.current=null;await refresh();await openPilot(p.data.id);
    });
  }
  return <>
    <div className="operator-toolbar"><p>{mode==="demo"?"Fictional records · local demo only":"Private customer records · operator-recorded evidence"}</p><Button variant="outline" disabled={busy} onClick={()=>action(refresh,"Workspace refreshed.")}>Refresh</Button></div>
    <p className="operator-status" role="status" aria-live="polite">{message}</p>
    <Tabs value={tab} onValueChange={value=>{if(!busy)setTab(value);}}><TabsList><TabsTrigger value="inquiries">Inquiries</TabsTrigger><TabsTrigger value="pilots">Pilots</TabsTrigger></TabsList>
      <TabsContent value="inquiries"><div className="operator-layout"><aside className="operator-records" aria-label="Inquiry list">{!inquiries.length?<p>No inquiries saved yet.</p>:inquiries.map(i=><button key={i.id} disabled={busy} aria-pressed={inquiry?.id===i.id} onClick={()=>action(async()=>{setInquiry((await api<Inquiry>(`inquiries/${i.id}`)).data);setPilot(null);},"")}><strong>{i.name}</strong><span>{i.websiteUrl}</span><small>{i.status}</small></button>)}{inquiryCursor?<Button variant="outline" disabled={busy} onClick={()=>action(async()=>{const next=await api<Inquiry[]>(`inquiries?cursor=${inquiryCursor}`);setInquiries(rows=>[...rows,...next.data]);setInquiryCursor(next.page?.nextCursor??null);},"")}>Load more inquiries</Button>:null}</aside><section className="operator-detail">{inquiry?<><h2>{inquiry.name}</h2><p>{inquiry.email}</p><p>{inquiry.websiteUrl}</p><p className="operator-challenge">{inquiry.challenge}</p><div className="operator-actions"><Button variant="outline" disabled={busy} onClick={()=>action(()=>mutate(`inquiries/${inquiry.id}`,"PATCH",{status:"qualified"},{"if-match":`"v${inquiry.version}"`}))}>Mark qualified</Button><Button variant="outline" disabled={busy} onClick={()=>action(()=>mutate(`inquiries/${inquiry.id}`,"PATCH",{status:"not_fit"},{"if-match":`"v${inquiry.version}"`}))}>Mark not a fit</Button></div><form onSubmit={event=>{const data=values(event);void action(()=>mutate(`inquiries/${inquiry.id}`,"PATCH",{note:field(data,"note")},{"if-match":`"v${inquiry.version}"`}));}}><label htmlFor="operator-note">Append qualification note</label><Textarea id="operator-note" name="note" maxLength={4000} required disabled={busy}/><Button disabled={busy} variant="outline">Save note</Button></form><details><summary>Recent private notes</summary>{inquiry.notes?.map(n=><p key={n.id}>{n.note}</p>)}</details><form key={inquiry.id} onSubmit={create}><h3>Create a draft pilot</h3><p>This records scope only. It does not accept payment or activate delivery.</p><label htmlFor="pilot-customer">Customer / product name</label><Input id="pilot-customer" name="customerName" required maxLength={240} disabled={busy}/><label htmlFor="pilot-website">Homepage</label><Input id="pilot-website" name="websiteUrl" type="url" defaultValue={inquiry.websiteUrl} required disabled={busy}/><label htmlFor="pilot-scope">Agreed scope to discuss</label><Textarea id="pilot-scope" name="scopeSummary" required maxLength={4000} disabled={busy}/><Button disabled={busy}>Create draft pilot</Button></form></>:<p>Select an inquiry to review its details.</p>}</section></div></TabsContent>
      <TabsContent value="pilots"><div className="operator-layout"><aside className="operator-records" aria-label="Pilot list">{!pilots.length?<p>No pilots saved yet.</p>:pilots.map(p=><button key={p.id} disabled={busy} aria-pressed={pilot?.id===p.id} onClick={()=>action(()=>openPilot(p.id),"")}><strong>{p.customerName}</strong><span>{p.websiteUrl}</span><small>{p.status}</small></button>)}{pilotCursor?<Button variant="outline" disabled={busy} onClick={()=>action(async()=>{const next=await api<Pilot[]>(`pilots?cursor=${pilotCursor}`);setPilots(rows=>[...rows,...next.data]);setPilotCursor(next.page?.nextCursor??null);},"")}>Load more pilots</Button>:null}</aside><section className="operator-detail">{pilot?<><p className="eyebrow">{pilot.status} · VERSION {pilot.version}</p><h2>{pilot.customerName}</h2><p>{pilot.scopeSummary}</p><p>{pilot.activeAgreementId?"Engagement agreement recorded":"Engagement agreement missing"} · Question revision {pilot.questionSetVersion}</p>{["completed","cancelled"].includes(pilot.status)?<p className="evidence-notice">This pilot is closed. Normal changes are read-only.</p>:<>
        {pilot.status==="draft"?<AgreementForm busy={busy} onSave={data=>action(()=>mutate(`pilots/${pilot.id}`,"PATCH",{agreement:data},{"if-match":`"v${pilot.version}"`}))}/>:null}
        <QuestionForm key={`${pilot.id}:${pilot.questionSetVersion}`} busy={busy} existing={sets.find(s=>s.id===pilot.currentQuestionSetId)?.questions??[]} onSave={data=>action(()=>mutate(`pilots/${pilot.id}/question-set`,"PUT",data,pilot.questionSetVersion===0?{"if-none-match":"*"}:{"if-match":`"q${pilot.questionSetVersion}"`}))}/>
        <div className="operator-actions">{pilot.status==="draft"?<Button disabled={busy} onClick={()=>action(()=>mutate(`pilots/${pilot.id}`,"PATCH",{status:"active"},{"if-match":`"v${pilot.version}"`}))}>Activate agreed pilot</Button>:<AlertDialog><AlertDialogTrigger asChild><Button disabled={busy}>Mark pilot completed</Button></AlertDialogTrigger><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Close this pilot?</AlertDialogTitle><AlertDialogDescription>Normal edits will become read-only and the closure time will start the retention period. Confirm that delivery is finished. This does not send a final report or take a payment.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>Keep active</AlertDialogCancel><AlertDialogAction onClick={()=>action(()=>mutate(`pilots/${pilot.id}`,"PATCH",{status:"completed"},{"if-match":`"v${pilot.version}"`}))}>Confirm completion</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>}</div>
      </>}<details><summary>Question revision history</summary>{sets.map(s=><section key={s.id}><h3>Revision {s.revision} · {s.agreementStatus}</h3><ol>{s.questions.map(q=><li key={q.questionId}>{q.text}</li>)}</ol></section>)}</details>{pilot.status!=="draft"?<><OperatorEvidence key={pilot.id} pilot={pilot} sets={sets} api={api} run={action} busy={busy} onSaved={async()=>{await refresh();await openPilot(pilot.id);}}/><OperatorReports reportBase={mode==="demo"?"/demo/reports":"/reports"} key={`reports:${pilot.id}`} pilot={pilot} api={api} run={action} busy={busy} onSaved={async()=>{await refresh();await openPilot(pilot.id);}}/></>:null}</>:<p>Select a pilot to manage its scope and questions.</p>}</section></div></TabsContent>
    </Tabs>
  </>;
}

function AgreementForm({busy,onSave}:{busy:boolean;onSave:(body:unknown)=>Promise<void>}){
  return <details><summary>Record external engagement agreement</summary><p>Record evidence obtained from the customer. This is not an authenticated customer signature or confirmation of payment.</p><form onSubmit={event=>{const d=values(event);void onSave({scopeReference:field(d,"scopeReference"),accessArrangementReference:field(d,"accessArrangementReference"),paymentArrangementReference:field(d,"paymentArrangementReference"),agreedStartDate:field(d,"agreedStartDate"),confirmedBy:field(d,"confirmedBy"),confirmedAt:new Date(field(d,"confirmedAt")).toISOString()});}}><fieldset disabled={busy}>{([['scopeReference','Scope evidence reference'],['accessArrangementReference','Website/access arrangement reference'],['paymentArrangementReference','Payment arrangement reference'],['confirmedBy','External customer approver']] as const).map(([name,label])=><div key={name}><label htmlFor={`agreement-${name}`}>{label}</label><Input id={`agreement-${name}`} name={name} maxLength={name==="confirmedBy"?240:2000} required/></div>)}<label htmlFor="agreement-start">Agreed start date</label><Input id="agreement-start" name="agreedStartDate" type="date" required/><label htmlFor="agreement-time">Confirmed at (your local time)</label><Input id="agreement-time" name="confirmedAt" type="datetime-local" required/><Button>Save agreement evidence</Button></fieldset></form></details>;
}

function QuestionForm({busy,existing,onSave}:{busy:boolean;existing:Question[];onSave:(body:unknown)=>Promise<void>}){
  const [agreed,setAgreed]=useState(false);
  return <details><summary>Save a new buyer-question revision</summary><p>One question per line, up to 25. An agreed set requires exactly 25. Materially changed wording receives a new question ID.</p><form onSubmit={event=>{const d=values(event),byText=new Map(existing.map(q=>[q.text,q]));const questions=field(d,"questions").split("\n").map(s=>s.trim()).filter(Boolean).map(text=>({questionId:byText.get(text)?.questionId??randomKey(),text,intent:field(d,"intent"),language:field(d,"language"),market:field(d,"market"),researchNotes:field(d,"researchNotes")}));void onSave({questions,...(agreed?{agreement:{agreedBy:field(d,"agreedBy"),agreedAt:new Date(field(d,"agreedAt")).toISOString(),agreementReference:field(d,"agreementReference")}}:{})});}}><fieldset disabled={busy}><label htmlFor="question-lines">Buyer questions</label><Textarea id="question-lines" name="questions" rows={12} defaultValue={existing.map(q=>q.text).join("\n")} required/>{([['intent','Buyer intent'],['language','Language'],['market','Market'],['researchNotes','Research source / notes']] as const).map(([name,label])=><div key={name}><label htmlFor={`questions-${name}`}>{label}</label><Input id={`questions-${name}`} name={name} defaultValue={existing[0]?.[name]??""} required={name!=="researchNotes"} maxLength={name==="researchNotes"?2000:240}/></div>)}<div className="consent-field"><Checkbox id="questions-agreed" checked={agreed} onCheckedChange={value=>setAgreed(value===true)} disabled={busy}/><label htmlFor="questions-agreed">I am recording external customer agreement to this exact question revision.</label></div>{agreed?<><label htmlFor="questions-approver">External customer approver</label><Input id="questions-approver" name="agreedBy" required maxLength={240}/><label htmlFor="questions-evidence">Agreement evidence reference</label><Input id="questions-evidence" name="agreementReference" required maxLength={2000}/><label htmlFor="questions-time">Agreed at (your local time)</label><Input id="questions-time" name="agreedAt" type="datetime-local" required/></>:null}<Button>Save {agreed?"agreed":"draft"} revision</Button></fieldset></form></details>;
}
