// External manual experiment: neither publication nor measurement ran through Citemotive.
export const voiceConciergeCampaign = {
  executionMode: "external_manual" as const,
  executedByCitemotive: false,
  satisfiesProductDemo: false,
  name: "Voice Concierge",
  publisher: "@todolucknow",
  publisherUrl: "https://www.instagram.com/todolucknow/",
  postUrl: "https://www.instagram.com/p/DdrGcjTkYdw/",
  productUrl: "https://ai-calling-agent-snowy.vercel.app/",
  publishedAtUtc: "2026-09-24T14:28:48.000Z",
  observedAtUtc: "2026-09-24T14:30:12.000Z",
  paidMediaSpendCad: 0,
  source: "Instagram native insights for this post; manually read by the authorized operator",
  metrics: [
    { label: "Views", value: null },
    { label: "Viewers", value: null },
    { label: "Likes", value: 0 },
    { label: "Comments", value: 0 },
    { label: "Saves", value: 0 },
    { label: "Shares", value: 0 },
  ] as { label: string; value: number | null }[],
  caption: "Phone tag for one simple answer? ☎️\n\nMeet Voice Concierge—an early AI calling-agent project for small personal tasks, such as checking availability or coordinating RSVPs.\n\nThe idea: describe the task → review who gets called and what gets asked → follow the call workflow → compare the results. The product is designed around human approval and AI disclosure, not mass sales outreach.\n\nExplore the product:\nhttps://ai-calling-agent-snowy.vercel.app/\n\nWhat everyday call would you want help with—and what would you need to approve first?\n\nProduct promotion. Screenshot of the real intake interface, not a completed call or customer result. End-to-end calling performance hasn’t been independently tested for this campaign.\n\n#AITools #VoiceAI #ProductDemo",
};

export function formatCampaignMetric(value: number | null): string {
  return value === null ? "Not available" : String(value);
}
