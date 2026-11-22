import type { Metadata } from "next";
import Link from "next/link";
import { SiteHeader,SiteFooter } from "@/app/ui/chrome";
import { OperatorWorkspace } from "@/app/ui/operator-workspace";
import { chatGPTSignInPath,chatGPTSignOutPath } from "@/app/chatgpt-auth";
import { operatorRuntime } from "@/lib/server/operator-runtime";
import { requireOperator } from "@/lib/server/operator-auth";
import { ApiError } from "@/lib/server/http";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Operator workspace | Citemotive",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function OperatorPage(){
  let failure:ApiError|undefined;
  try{await requireOperator(await operatorRuntime());}catch(error){failure=error instanceof ApiError?error:new ApiError(503,"OPERATOR_UNAVAILABLE","Operator access is temporarily unavailable.");}
  return <><SiteHeader/><main className="shell operator-main"><div className="operator-heading"><div><p className="eyebrow">INTERNAL DELIVERY</p><h1>Operator workspace</h1></div>{!failure?<a className="subtle-link" href={chatGPTSignOutPath()} target="_top">Sign out</a>:null}</div>{failure?<section className="operator-empty"><h2>{failure.status===401?"Sign in to continue":failure.status===403?"Operator access required":"Workspace setup in progress"}</h2><p>{failure.message}</p><p>Sign-in alone does not grant access. Every operator must also be on the active allowlist. No customer records are shown here.</p>{failure.status===401?<a className="text-link" href={chatGPTSignInPath("/operator")} target="_top">Sign in with ChatGPT</a>:<Link href="/demo" className="text-link">View the public technical demo →</Link>}</section>:<OperatorWorkspace/>}</main><SiteFooter/></>;
}
