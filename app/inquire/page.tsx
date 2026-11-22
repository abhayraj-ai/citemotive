import type { Metadata } from "next";
import Link from "next/link";
import { env } from "cloudflare:workers";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { InquiryForm } from "@/app/ui/inquiry-form";
export const metadata: Metadata = {title:"Discuss a six-week pilot | Citemotive"};
export const dynamic="force-dynamic";
export default async function InquirePage({searchParams}:{searchParams:Promise<{auditId?:string|string[]}>}) {
  const requested=(await searchParams).auditId;
  const auditId=typeof requested==="string"?requested:requested?"invalid":undefined;
  const ready=env.CM_INTAKE_READY==="verified" && env.CM_INGRESS==="verified-sites" && !!env.DB && !!env.CM_REQUEST_SECRET && !!env.CM_PUBLIC_ORIGIN;
  return <><SiteHeader/><main className="shell content-main"><p className="eyebrow">A DEFINED FIRST ENGAGEMENT</p><h1>Start with a<br/><span>focused pilot.</span></h1><div className="inquiry-layout"><section className="offer-summary"><h2>US$1,500 · six weeks</h2><p>For small B2B software teams that want clearer product information and an honest record of how AI answers change.</p><ul><li>25 agreed buyer questions and a baseline</li><li>Up to three page improvements, each requiring your approval</li><li>Weekly evidence logs and a final report</li><li>Separate tracking of recommendations, referral visits, and qualified leads</li></ul><p>No guaranteed rankings, recommendations, or revenue. No automatic renewal.</p><Link href="/demo" className="text-link">Inspect the technical demo →</Link></section><InquiryForm key={auditId??"direct"} ready={ready} auditId={auditId}/></div></main><SiteFooter/></>;
}
