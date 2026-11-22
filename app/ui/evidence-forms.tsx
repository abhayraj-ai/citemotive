"use client";
import { useId,useState,type FormEvent } from "react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Select,SelectTrigger,SelectValue,SelectContent,SelectItem } from "@/components/ui/select";
import type { ObservationInput,OutcomeInput,ImprovementInput } from "@/lib/evidence-contract";

export type Observation=ObservationInput&{id:string;supersededBy:string|null;responsePurgedAt:string|null;responseAvailability:"retained"|"expired_pending_purge"|"purged"};
export type Outcome=OutcomeInput&{id:string;supersededBy:string|null};
export type QuestionSet={id:string;revision:number;agreementStatus:string;questions:{questionId:string;text:string}[]};
type Save=(input:unknown)=>Promise<void>;
export function text(d:FormData,name:string){return String(d.get(name)??"").trim();}
function data(e:FormEvent<HTMLFormElement>){e.preventDefault();return new FormData(e.currentTarget);}
export function instant(d:FormData,name:string){return new Date(text(d,name)).toISOString();}
export function localTime(value?:string){if(!value)return "";const date=new Date(value);return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,23);}
export function Field({name,label,value="",multiline=false,required=true,maxLength=2000,type="text"}:{name:string;label:string;value?:string;multiline?:boolean;required?:boolean;maxLength?:number;type?:string}){
  const id=useId();return <div><label htmlFor={id}>{label}</label>{multiline?<Textarea id={id} name={name} defaultValue={value} required={required} maxLength={maxLength} rows={4}/>:<Input id={id} name={name} defaultValue={value} required={required} maxLength={maxLength} type={type} {...(type==="datetime-local"?{step:"0.001"}:type==="number"?{min:0,step:1,max:Number.MAX_SAFE_INTEGER}:{})}/>}</div>;
}
export function Choice({name,label,value,onChange,options,disabled=false}:{name:string;label:string;value:string;onChange:(value:string)=>void;options:{value:string;label:string}[];disabled?:boolean}){
  const id=useId();return <div><label htmlFor={id}>{label}</label><Select name={name} value={value} onValueChange={onChange} disabled={disabled}><SelectTrigger id={id} className="w-full"><SelectValue placeholder="Choose…"/></SelectTrigger><SelectContent>{options.map(o=><SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}</SelectContent></Select></div>;
}
export function Correction({id}:{id?:string}){return id?<><p>Appending a correction to <code>{id}</code>. The original stays in history.</p><Field name="correctionReason" label="Why is this evidence being corrected?" maxLength={2000}/></>:null;}
const flagValue=(v:boolean|null|undefined)=>v===true?"yes":v===false?"no":"unknown";
const flags=[{value:"unknown",label:"Unknown / not assessed"},{value:"yes",label:"Yes"},{value:"no",label:"No"}];

export function ObservationForm({busy,sets,existing,onSave}:{busy:boolean;sets:QuestionSet[];existing?:Observation;onSave:Save}){
  const options=sets.filter(s=>s.agreementStatus==="agreed").flatMap(s=>s.questions.map(q=>({value:`${s.revision}:${q.questionId}`,label:`Revision ${s.revision} · ${q.text}`})));
  const [question,setQuestion]=useState(existing?`${existing.questionSetRevision}:${existing.questionId}`:""),[status,setStatus]=useState(existing?.runStatus??"success"),[method,setMethod]=useState(existing?.collectionMethod??"manual_ui");
  const [mentioned,setMentioned]=useState(flagValue(existing?.mentioned)),[recommended,setRecommended]=useState(flagValue(existing?.recommended)),[cited,setCited]=useState(flagValue(existing?.cited));
  if(existing&&!options.some(o=>o.value===question))options.push({value:question,label:`Revision ${existing.questionSetRevision} · ${existing.promptText}`});
  return <form onSubmit={e=>{const d=data(e),[revision,questionId]=question.split(":"),flag=(v:string)=>status!=="success"||v==="unknown"?null:v==="yes";void onSave({questionSetRevision:Number(revision),questionId,promptText:text(d,"promptText"),platform:text(d,"platform"),model:text(d,"model")||null,collectionMethod:method,searchMode:text(d,"searchMode"),language:text(d,"language"),market:text(d,"market"),observedAt:instant(d,"observedAt"),runStatus:status,sourceReference:text(d,"sourceReference"),responseText:String(d.get("responseText")??"")||null,citations:text(d,"citations").split("\n").map(url=>url.trim()).filter(Boolean).map(url=>({url,...(existing?.citations.find(c=>c.url===url)?.label?{label:existing.citations.find(c=>c.url===url)!.label}:{})})),mentioned:flag(mentioned),recommended:flag(recommended),cited:flag(cited),failureReason:status==="success"?null:text(d,"failureReason"),...(existing?{supersedesId:existing.id,correctionReason:text(d,"correctionReason")}: {})});}}>
    <fieldset disabled={busy}><Correction id={existing?.id}/><Choice name="question" label="Agreed buyer question" value={question} onChange={setQuestion} options={options} disabled={busy||!!existing}/>
    <Field name="promptText" label="Exact prompt used" value={existing?.promptText} multiline maxLength={10000}/>
    <div className="evidence-grid"><Field name="platform" label="Platform" value={existing?.platform} maxLength={240}/><Field name="model" label="Model (blank if unknown)" value={existing?.model??""} required={false} maxLength={240}/><Choice name="collectionMethod" label="Collection method" value={method} onChange={v=>setMethod(v as typeof method)} disabled={busy} options={[{value:"manual_ui",label:"Manual UI observation"},{value:"manual_api_record",label:"Manual API record"}]}/><Field name="searchMode" label="Search mode / settings" value={existing?.searchMode} maxLength={240}/><Field name="language" label="Language" value={existing?.language} maxLength={240}/><Field name="market" label="Market" value={existing?.market} maxLength={240}/></div>
    <Field name="observedAt" label="Observed at (your local time)" type="datetime-local" value={localTime(existing?.observedAt)}/><Field name="sourceReference" label="Private capture / source reference" value={existing?.sourceReference}/>
    <Choice name="runStatus" label="Run status" value={status} onChange={v=>setStatus(v as typeof status)} disabled={busy} options={[{value:"success",label:"Success"},{value:"failed",label:"Failed"},{value:"unavailable",label:"Unavailable"}]}/>
    {status!=="success"?<><p>All three assessments will be saved as unknown.</p><Field name="failureReason" label="Failure / unavailable reason" value={existing?.failureReason??""}/></>:<div className="evidence-grid">{([["mentioned","Brand mentioned",mentioned,setMentioned],["recommended","Product recommended",recommended,setRecommended],["cited","Customer website cited",cited,setCited]] as const).map(([name,label,value,onChange])=><Choice key={name} name={name} label={label} value={value} onChange={onChange} options={flags} disabled={busy}/>)}</div>}
    <Field name="responseText" label="Raw response (optional, maximum 64 KiB UTF-8)" value={existing?.responseText??""} multiline required={false} maxLength={65536}/><Field name="citations" label="Citation HTTPS URLs (one per line, up to 100)" value={existing?.citations.map(c=>c.url).join("\n")} multiline required={false} maxLength={100000}/>
    <Button disabled={busy||!question}>Save {existing?"observation correction":"observation"}</Button></fieldset>
  </form>;
}

export function OutcomeForm({busy,existing,onSave}:{busy:boolean;existing?:Outcome;onSave:Save}){
  const [metric,setMetric]=useState(existing?.metric??"ai_referral_visits"),[known,setKnown]=useState(existing?.value!=null?"measured":"unknown");
  return <form onSubmit={e=>{const d=data(e);void onSave({metric,periodStart:existing?.periodStart??instant(d,"periodStart"),periodEnd:existing?.periodEnd??instant(d,"periodEnd"),value:known==="unknown"?null:Number(text(d,"value")),missingReason:known==="unknown"?text(d,"missingReason"):null,sourceReference:existing?.sourceReference??text(d,"sourceReference"),method:text(d,"method"),definition:text(d,"definition"),limitations:text(d,"limitations"),...(existing?{supersedesId:existing.id,correctionReason:text(d,"correctionReason")}: {})});}}><fieldset disabled={busy}><Correction id={existing?.id}/>
    <Choice name="metric" label="Outcome metric" value={metric} onChange={v=>setMetric(v as typeof metric)} disabled={busy||!!existing} options={[{value:"ai_referral_visits",label:"AI-referral visits"},{value:"qualified_leads",label:"Qualified leads"}]}/>
    {existing?<p>Same series: {existing.periodStart} → {existing.periodEnd} · {existing.sourceReference}</p>:<><Field name="periodStart" label="Period start (your local time)" type="datetime-local"/><Field name="periodEnd" label="Period end, exclusive (your local time)" type="datetime-local"/><Field name="sourceReference" label="Analytics / CRM source reference"/></>}
    <Choice name="known" label="Measurement availability" value={known} onChange={setKnown} disabled={busy} options={[{value:"unknown",label:"Unknown / missing"},{value:"measured",label:"Measured value (including zero)"}]}/>
    {known==="unknown"?<Field name="missingReason" label="Why is this metric unknown?" value={existing?.missingReason??""}/>:<Field name="value" label="Measured count" type="number" value={existing?.value?.toString()??""}/>}
    <Field name="method" label="Collection / attribution method" value={existing?.method} multiline maxLength={4000}/><Field name="definition" label="Exact metric definition" value={existing?.definition} multiline maxLength={4000}/><Field name="limitations" label="Limitations (do not imply causation)" value={existing?.limitations} multiline required={false} maxLength={4000}/><Button>Save {existing?"outcome correction":"outcome"}</Button>
  </fieldset></form>;
}

export function ProposalForm({busy,existing,onSave}:{busy:boolean;existing?:ImprovementInput;onSave:Save}){
  return <form onSubmit={e=>{const d=data(e);void onSave({pageUrl:text(d,"pageUrl"),rationale:text(d,"rationale"),proposedChange:text(d,"proposedChange")});}}><fieldset disabled={busy}><Field name="pageUrl" label="Customer page HTTPS URL" type="url" value={existing?.pageUrl} maxLength={2048}/><Field name="rationale" label="Why this change?" value={existing?.rationale} multiline maxLength={4000}/><Field name="proposedChange" label="Exact proposed change" value={existing?.proposedChange} multiline maxLength={16000}/><Button>{existing?"Save new proposal revision":"Create improvement"}</Button></fieldset></form>;
}
