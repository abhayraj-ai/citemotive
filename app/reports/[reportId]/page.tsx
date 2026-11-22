import type { Metadata } from "next";
import { SharedReport } from "@/app/ui/shared-report";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Confidential report | Citemotive",description:"A private, reviewed pilot report. A valid access link is required.",robots:{index:false,follow:false},referrer:"no-referrer"};
export default async function ReportPage({params}:{params:Promise<{reportId:string}>}){
  const {reportId}=await params;
  // This server shell must never load report data or serialize credentials.
  return <SharedReport key={reportId} reportId={reportId}/>;
}
