"use client";
import { useEffect,useRef,useState } from "react";
import { flushSync } from "react-dom";
import { Button } from "@/components/ui/button";
import { CustomerReportView } from "./customer-report";
import type { CustomerReport } from "@/lib/report-projection";
type Read={data:CustomerReport;meta:{access:{expiresAt:string;csrfToken:string}}};
class AccessError extends Error{constructor(public status:number,message:string){super(message);}}
async function request<T>(url:string,options:RequestInit={}):Promise<T>{
  const r=await fetch(url,{...options,credentials:"same-origin",cache:"no-store",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(20000),headers:{"content-type":"application/json",...options.headers}});
  if(!r.ok){throw new AccessError(r.status,r.status===404?"This report is unavailable. Reopen a valid original link or ask Citemotive for a new one.":r.status===429?"Too many access requests. Wait before trying again.":"Report access could not be confirmed. Try again later.");}
  return (r.status===204?null:await r.json()) as T;
}
export function SharedReport({reportId}:{reportId:string}){
  const url=`/api/v1/shared-reports/${reportId}`;
  const [report,setReport]=useState<Read|null>(null),[message,setMessage]=useState("Checking confidential report access…"),[busy,setBusy]=useState(true),[closing,setClosing]=useState(false);
  const initial=useRef<Promise<Read>|null>(null),generation=useRef(0),stopped=useRef(false),csrf=useRef(""),closeLock=useRef(false);
  useEffect(()=>{
    let alive=true;
    async function open(){
      let token:string|null=null;
      try{
        const fragment=window.location.hash;
        // Strip before any exchange or report fetch; never persist the capability.
        window.history.replaceState(null,"",window.location.pathname);
        if(!/^[a-f0-9]{32}$/.test(reportId))throw new AccessError(404,"This report is unavailable. Open a valid original report link.");
        if(fragment){
          const match=fragment.match(/^#token=([a-f0-9]{64})$/);if(!match)throw new AccessError(404,"This link is malformed. Ask for the original confidential link.");token=match[1];
          try{await request(url+"/session",{method:"POST",headers:{authorization:`Bearer ${token}`},body:"{}"});}
          catch(e){
            if(e instanceof AccessError&&e.status<500)throw e;
            // Lost response: a cookie may already have arrived. Reconcile once.
            try{return await request<Read>(url);}catch(readError){
              if(!(readError instanceof AccessError)||readError.status!==404)throw readError;
              await request(url+"/session",{method:"POST",headers:{authorization:`Bearer ${token}`},body:"{}"});
            }
          }
          token=null;
          try{return await request<Read>(url);}catch(e){if(e instanceof AccessError&&e.status===404)throw new AccessError(404,"Refreshable access could not be established. Cookies may be blocked, or the link may have expired or been revoked. No token is saved in browser storage.");throw e;}
        }
        return await request<Read>(url);
      }finally{token=null;}
    }
    async function show(promise:Promise<Read>){
      const current=++generation.current;setReport(null);setBusy(true);setMessage("Checking confidential report access…");
      try{const value=await promise;if(alive&&current===generation.current&&!stopped.current&&document.visibilityState!=="hidden"){csrf.current=value.meta.access.csrfToken;setReport(value);setMessage("");}}
      catch(e){if(alive&&current===generation.current)setMessage(e instanceof Error?e.message:"Report unavailable.");}
      finally{if(alive&&current===generation.current)setBusy(false);}
    }
    // Strict Mode effect replay shares the same exchange, never two submissions.
    initial.current??=open();void show(initial.current);
    function hide(){generation.current++;flushSync(()=>setReport(null));}
    function activate(){if(!stopped.current)void show(initial.current!.then(()=>request<Read>(url)));}
    function visibility(){if(document.visibilityState==="hidden")hide();else activate();}
    function pageshow(event:PageTransitionEvent){if(event.persisted)activate();}
    function newLink(){stopped.current=false;csrf.current="";setClosing(false);initial.current=open();void show(initial.current);}
    window.addEventListener("pagehide",hide);window.addEventListener("pageshow",pageshow);window.addEventListener("hashchange",newLink);document.addEventListener("visibilitychange",visibility);
    return()=>{alive=false;window.removeEventListener("pagehide",hide);window.removeEventListener("pageshow",pageshow);window.removeEventListener("hashchange",newLink);document.removeEventListener("visibilitychange",visibility);};
  },[url,reportId]);
  useEffect(()=>{
    if(!report)return;const remaining=Date.parse(report.meta.access.expiresAt)-Date.now();
    const timer=setTimeout(()=>{generation.current++;setReport(null);setMessage("This browser’s access has expired. Reopen a still-valid original link.");},Math.max(0,remaining));return()=>clearTimeout(timer);
  },[report]);
  async function close(){
    if(closeLock.current)return;closeLock.current=true;stopped.current=true;generation.current++;setReport(null);setBusy(true);setClosing(true);setMessage("Closing this browser’s access…");
    try{
      if(closing){try{csrf.current=(await request<Read>(url)).meta.access.csrfToken;}catch(e){if(!(e instanceof AccessError)||e.status!==404)throw e;}}
      await request(url+"/session",{method:"DELETE",headers:{"x-csrf-token":csrf.current}});csrf.current="";setClosing(false);setMessage("This browser’s report access is closed. Previously saved copies cannot be recalled.");}
    catch{setMessage("Closing access was not confirmed. The report is hidden, but browser access may remain. Retry closing access.");}
    finally{closeLock.current=false;setBusy(false);}
  }
  return <main className="shared-report-page"><a className="brand" href="/" rel="noreferrer">Citemotive</a><h1>Confidential pilot report</h1><p>Only the reviewed snapshot is shown. Anyone with the original link can open it until it expires or is revoked.</p><p>This browser may retain access for up to 24 hours, even after the tab or browser closes. Avoid shared devices, or close report access when finished.</p><p role="status" aria-live="polite">{message}</p>
    {report?<><p className="report-time">This browser’s access expires {report.meta.access.expiresAt}. Refreshing does not extend it.</p><Button variant="outline" disabled={busy} onClick={close}>Close report access on this browser</Button><CustomerReportView report={report.data}/></>:closing?<Button disabled={busy} onClick={close}>Retry closing access</Button>:null}
    {!busy&&!report&&!stopped.current?<Button variant="outline" onClick={()=>window.location.reload()}>Check access again</Button>:null}
    <noscript>JavaScript and first-party cookies are required to open this confidential report.</noscript>
  </main>;
}
