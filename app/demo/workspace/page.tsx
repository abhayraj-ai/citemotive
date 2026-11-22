import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { DemoWorkspace } from "@/app/ui/demo-workspace";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Fictional delivery workspace | Citemotive", robots: { index: false, follow: false }, referrer: "no-referrer" };
export default function DemoWorkspacePage() {
  return <><SiteHeader /><main className="shell operator-main demo-workspace-main"><p className="eyebrow">THE WORKFLOW LAB</p><h1>Fictional pilot workspace</h1><DemoWorkspace /></main><SiteFooter /></>;
}
