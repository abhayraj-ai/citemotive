import { z } from "zod";

export const inquiryConsent = {
  version: "inquiry-contact-v1-2026-09-23",
  text: "I agree that Citemotive may store these details and contact me to handle this inquiry. This is not a marketing subscription.",
} as const;

// Syntax only: this function does not resolve or fetch an address. The live
// audit transport must independently enforce the actual connection destination.
export function websiteOrigin(value: string): string | null {
  if (!/^https:\/\/[a-z0-9.-]+\/?$/i.test(value)) return null;
  try {
    const u = new URL(value);
    const host = u.hostname;
    if (u.protocol !== "https:" || u.port || u.username || u.password || u.search || u.hash || u.pathname !== "/") return null;
    if (!host.includes(".") || host.endsWith(".") || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
    if (/(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(host)) return null;
    if (!host.split(".").every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label))) return null;
    return u.origin + "/";
  } catch { return null; }
}

export const inquirySchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(254),
  websiteUrl: z.string().trim().max(2048).refine(v => websiteOrigin(v) !== null, "Use a public HTTPS homepage, without a path, port, query or fragment.").transform(v => websiteOrigin(v)!),
  challenge: z.string().trim().min(1).max(2000),
  consent: z.object({ accepted: z.literal(true), textVersion: z.literal(inquiryConsent.version) }).strict(),
  auditId: z.string().regex(/^[a-f0-9]{32}$/).optional(),
}).strict();

export type InquiryInput = z.infer<typeof inquirySchema>;
export type InquiryReceipt = { receiptId: string; receivedAt: string; status: "received" };
