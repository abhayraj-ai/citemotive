import type { Metadata } from "next";
import { SiteHeader,SiteFooter } from "@/app/ui/chrome";
import { PublicAuditView } from "@/app/ui/public-audit";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Saved technical audit | Citemotive",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function AuditPage({params}:{params:Promise<{auditId:string}>}){
  const {auditId}=await params;
  return <><SiteHeader/><PublicAuditView key={auditId} auditId={auditId}/><SiteFooter/></>;
}
