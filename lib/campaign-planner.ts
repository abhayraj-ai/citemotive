import { z } from "zod";

export const channels = ["linkedin", "instagram", "email", "press"] as const;
export type Channel = typeof channels[number];
export const channelLabels: Record<Channel, string> = { linkedin: "LinkedIn", instagram: "Instagram", email: "Email", press: "PR pitch" };
const required = (max: number) => z.string().trim().min(1, "This field is required.").max(max);
export const validCampaignDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && value >= "2000-01-01" && value <= "2100-12-31" && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
export const briefSchema = z.object({
  kind: z.enum(["product", "person"]), name: required(100), announcement: required(500), audience: required(300),
  goal: z.enum(["leads", "attendance", "awareness"]), facts: required(2000), sources: required(2000),
  tone: z.enum(["clear", "warm", "bold"]), cta: required(120),
  url: z.string().trim().max(2048).refine(value => { try { const u = new URL(value); return u.protocol === "https:" && !!u.hostname && !u.username && !u.password; } catch { return false; } }, "Use a complete HTTPS URL without a username or password."),
  startDate: z.string().refine(value => validCampaignDate(value) && value <= "2100-12-24", "Choose a valid calendar date between 2000 and December 24, 2100."),
  channels: z.array(z.enum(channels)).min(1, "Choose at least one channel.").max(4).refine(value => new Set(value).size === value.length),
}).strict();
export type CampaignBrief = z.infer<typeof briefSchema>;
export type CampaignAsset = { id: string; channel: Channel; stage: string; date: string; title: string; body: string; link: string; revision: number; reviewed: boolean; checks: { facts: boolean; rights: boolean; disclosure: boolean } };
export type CampaignPlan = { version: 1; brief: CampaignBrief; assets: CampaignAsset[] };
export const emptyChecks = () => ({ facts: false, rights: false, disclosure: false });
export const examples: Record<"product" | "person", CampaignBrief> = {
  product: { kind: "product", name: "FlowLedger", announcement: "A shared invoice tracker for small agencies", audience: "Owners of five-person creative agencies", goal: "leads", facts: "Shows invoice status in a shared team view.\nLets a team assign an owner to each invoice.\nKeeps an activity history for each record.", sources: "Fictional product brief supplied for this example. All claims require verification before publication.", tone: "clear", cta: "Explore the product demo", url: "https://flowledger.example/demo", startDate: "2026-09-28", channels: ["linkedin", "instagram", "email", "press"] },
  person: { kind: "person", name: "Maya Rivers", announcement: "An intimate live music session in Toronto", audience: "Toronto listeners who enjoy acoustic live performances", goal: "attendance", facts: "The proposed format includes a live acoustic set.\nThe proposed session includes an audience conversation.\nDate, venue and ticket availability must be confirmed.", sources: "Entirely fictional artist and event. No representation, image rights or venue agreement exists.", tone: "warm", cta: "Read the event details", url: "https://maya-rivers.example/session", startDate: "2026-09-28", channels: ["instagram", "email", "press"] },
};
const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "campaign";
export function campaignLink(brief: CampaignBrief, channel: Channel, id: string) {
  const url = new URL(brief.url); url.hash = "";
  url.searchParams.set("utm_source", channel); url.searchParams.set("utm_medium", channel === "email" ? "email" : channel === "press" ? "pr" : "social");
  url.searchParams.set("utm_campaign", slug(brief.name + "-" + brief.announcement)); url.searchParams.set("utm_content", id);
  return url.toString();
}
export function generatePlan(input: CampaignBrief): CampaignPlan {
  const brief = briefSchema.parse(input);
  const facts = brief.facts.split("\n").map(x => x.trim()).filter(Boolean);
  const opener = brief.tone === "warm" ? "Something to share with you:" : brief.tone === "bold" ? "Meet what’s next:" : "Introducing";
  const audience = `For ${brief.audience}.`;
  const assets = brief.channels.flatMap(channel => (channel === "press" ? [0] : [0, 1, 2]).map(stageIndex => {
    const stage = ["Introduce", "Explain", "Invite"][stageIndex]; const id = `${channel}-${stageIndex + 1}`;
    const date = new Date(Date.parse(brief.startDate + "T12:00:00Z") + stageIndex * 3 * 86400000).toISOString().slice(0, 10);
    const link = campaignLink(brief, channel, id);
    const headline = stageIndex === 0 ? `${opener} ${brief.name}` : stageIndex === 1 ? `A closer look at ${brief.name}` : brief.cta;
    const detail = stageIndex === 1 ? facts.map(f => `• ${f}`).join("\n") : facts[stageIndex % facts.length];
    const core = `${headline}\n\n${brief.announcement}.\n${audience}\n\n${detail}\n\n${brief.cta}: ${link}`;
    const body = channel === "press" ? `Subject: Story idea — ${brief.name}: ${brief.announcement}\n\nHello,\n\nI’m sharing a story idea about ${brief.name}, for readers interested in ${brief.audience}.\n\n${brief.announcement}.\n\nBackground facts to verify:\n${facts.map(f => `• ${f}`).join("\n")}\n\nDetails: ${link}\n\nIf this fits your coverage, I can provide approved background materials.\n\n[Add the authorized sender’s name and contact details before sending.]` : channel === "email" ? `Subject: ${headline}\n\n${core}\n\n[Add authorized sender details and applicable unsubscribe information before sending.]` : channel === "instagram" ? `${headline}\n\n${brief.announcement}.\n\n${detail}\n\n${brief.cta} — see the approved profile link.\n\n[Use an image or clip you have permission to publish. Add any required sponsorship disclosure.]` : core;
    return { id, channel, stage, date, title: `${channelLabels[channel]} · ${stage}`, body, link, revision: 1, reviewed: false, checks: emptyChecks() };
  }));
  return { version: 1, brief, assets };
}
export function reviseAsset(asset: CampaignAsset, patch: Partial<Pick<CampaignAsset, "body" | "date">>): CampaignAsset {
  if ((patch.body === undefined || patch.body === asset.body) && (patch.date === undefined || patch.date === asset.date)) return asset;
  return { ...asset, ...patch, revision: asset.revision + 1, reviewed: false, checks: emptyChecks() };
}
export function reviewAsset(asset: CampaignAsset): CampaignAsset {
  if (!asset.body.trim() || !validCampaignDate(asset.date) || !Object.values(asset.checks).every(Boolean)) throw new Error("Provide copy and a valid planned date, then review facts, rights and disclosures.");
  return { ...asset, reviewed: true };
}
export const measurementPlan = {
  leads: ["Primary: qualified inquiries or trial requests, with an agreed qualification definition.", "Supporting: tagged landing-page visits and completed calls to action.", "Record source and period. Do not count impressions as leads or claim causal lift from a before/after change."],
  attendance: ["Primary: verified registrations or ticket actions from the campaign.", "Supporting: event-page visits and responses to the invitation.", "Distinguish a link click, reservation and attended event. Do not imply ticket availability without confirmation."],
  awareness: ["Primary: relevant audience reach using a defined platform/source and period.", "Supporting: meaningful engagement and verified earned coverage.", "Do not sum platform reach as unique people. Unknown measurements remain unknown."],
};
export function exportPlan(plan: CampaignPlan) {
  return { ...plan, disclosure: "Temporary planning workpad. Template-generated drafts, not AI research. Self-review is not customer approval. Nothing has been sent, scheduled or published. No performance has been measured." };
}
export function planMarkdown(plan: CampaignPlan) {
  return [`# ${plan.brief.name} — campaign draft`, exportPlan(plan).disclosure, `## Brief\n${plan.brief.announcement}\nAudience: ${plan.brief.audience}\nGoal: ${plan.brief.goal}`, `## Supplied facts\n${plan.brief.facts}\n\nSource notes (not independently verified):\n${plan.brief.sources}`, ...plan.assets.map(asset => `## ${asset.title}\nPlanned date: ${asset.date} (not scheduled)\nRevision: ${asset.revision} · ${asset.reviewed ? "Self-reviewed draft — not customer approval" : "Needs review"}\n\n${asset.body}\n\nCampaign link: ${asset.link}`), `## Measurement plan\n${measurementPlan[plan.brief.goal].join("\n\n")}`, "## Before distribution\nVerify every fact; obtain the subject’s/client’s approval and asset rights; select authorized accounts or appropriate recipients; review disclosures and applicable communication requirements. This pack grants no permission to publish."].join("\n\n");
}
