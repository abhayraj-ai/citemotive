import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { DemoJourney } from "@/app/ui/demo-journey";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Try the audit-to-inquiry demo | Citemotive",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function DemoJourneyPage({searchParams}:{searchParams:Promise<{auditId?:string|string[]}>}){
  const value=(await searchParams).auditId;
  return <><SiteHeader/><DemoJourney auditId={typeof value==="string"?value:value?"invalid":undefined}/><SiteFooter/></>;
}
