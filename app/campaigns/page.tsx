import type { Metadata } from "next";
import { SiteHeader, SiteFooter } from "@/app/ui/chrome";
import { CampaignPlanner } from "@/app/ui/campaign-planner";
export const metadata: Metadata = { title: "Campaign workpad | Citemotive", description: "Turn a product or personal-brand brief into editable campaign drafts and an exportable editorial plan." };
export default function CampaignsPage() { return <><SiteHeader/><main className="shell campaign-main"><div className="campaign-heading"><div><p className="eyebrow">CAMPAIGN WORKPAD</p><h1>A brief. A plan.<br/><span>Your next campaign.</span></h1></div><p>Build a draft pack for a product or personal brand. Edit the words, review the claims, and take the plan with you.</p></div><CampaignPlanner/></main><SiteFooter/></>; }
