import type { Metadata } from "next";
import { SharedReport } from "@/app/ui/shared-report";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fictional confidential report | Citemotive", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default async function DemoReportPage({ params }: { params: Promise<{ reportId: string }> }) {
  const { reportId } = await params;
  return <><div className="fixture-banner">FICTIONAL LOCAL REPORT — no real customer, AI result, payment or publication</div><SharedReport key={reportId} reportId={reportId} /></>;
}
