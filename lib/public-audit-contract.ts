import { z } from "zod";

// Versioned, authored descriptions. Never substitute scraped page text here.
export const auditCheckCatalog = {
  "oai-searchbot": ["OAI-SearchBot homepage access", "Review robots.txt and actual server access. Permission does not prove a crawler visited."],
  googlebot: ["Googlebot homepage access", "Review robots.txt and actual server access. Permission does not prove indexing."],
  indexing: ["Homepage indexing signals", "Review deliberate noindex rules before changing them. Eligibility is not actual indexing."],
  title: ["Descriptive page title", "Use a concise title naming the product and its purpose. Length is an editorial heuristic, not a ranking rule."],
  description: ["Page description", "Describe the product, audience and purpose clearly. This is not a verified AI ranking factor."],
  h1: ["Clear primary heading", "Use a clear product heading. A single H1 is a clarity convention, not a visibility guarantee."],
  text: ["Readable product information", "Make essential product information available in the initial page text. Word count alone does not measure quality."],
  "product-links": ["Links to buyer information", "Link to relevant pricing, features, integrations and comparisons. URL-word matching can miss equivalent pages."],
  schema: ["Structured data syntax", "Match structured data to visible content. A syntax check does not prove schema completeness or rich-result eligibility."],
  canonical: ["Canonical page reference", "Review the preferred page for duplicates. Missing canonical markup alone does not prevent discovery."],
  sitemap: ["Sitemap discovery", "Review sitemap availability and canonical URLs. A missing optional sitemap is not evidence that crawlers are blocked."],
} as const;
export type AuditCheckCode = keyof typeof auditCheckCatalog;
const code = z.enum(Object.keys(auditCheckCatalog) as [AuditCheckCode,...AuditCheckCode[]]);
export const publicAuditSchema = z.object({
  id:z.string().regex(/^[a-f0-9]{32}$/), websiteUrl:z.string().url(),
  status:z.enum(["complete","partial"]), checkedAt:z.string().datetime(), expiresAt:z.string().datetime(),
  checkVersion:z.string().regex(/^[a-zA-Z0-9._-]{1,100}$/),
  findings:z.array(z.object({code,result:z.enum(["pass","review","unknown"]),evidence:z.object({url:z.string().url(),httpStatus:z.number().int().min(100).max(599).nullable(),observedAt:z.string().datetime()}).strict(),explanation:z.string().max(2000),suggestedAction:z.string().max(2000)}).strict()).min(1).max(50),
  limitations:z.array(z.string().max(2000)).max(25),
}).strict();
export type PublicAudit = z.infer<typeof publicAuditSchema>;
