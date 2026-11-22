import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { DemoWorkbench } from "@/app/ui/demo-workbench";
import Link from "next/link";
export const metadata: Metadata = { title: "A reproducible discovery demo | Citemotive", description: "Inspect a fictional product's before-and-after source and run Citemotive's technical discovery checks. Not a customer case study." };
export default function DemoPage() {
  return <><SiteHeader /><main className="shell demo-main"><p className="eyebrow">THE EVIDENCE LAB</p><h1>Proof you can <span>inspect.</span></h1><p className="demo-intro">Compare two source versions of FlowLedger, a fictional B2B product. Run the same technical checks on both.</p><p className="demo-actions"><Link className="text-link" href="/demo/journey">Try the local audit-to-inquiry journey</Link><Link className="text-link" href="/demo/report">Explore the synthetic report walkthrough</Link></p><DemoWorkbench /></main><SiteFooter /></>;
}
