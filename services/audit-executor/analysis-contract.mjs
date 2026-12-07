import { z } from "zod";

import { homeCodes, auxiliaryCodes } from "../../lib/audit-execution-contract.ts";
export { homeCodes, auxiliaryCodes };
const text = z.string().max(1024 * 1024).refine(value => Buffer.byteLength(value) <= 1024 * 1024);
const url = z.string().url().max(2048);
const resource = z.object({
  status: z.number().int().min(200).max(599).nullable(), text,
  contentType: z.string().max(16384),
}).strict();
const nullableText = (max) => z.string().max(max).nullable();
const sitemapSummary = z.object({
  kind: z.enum(["index", "urlset", "unreadable"]), productSitemap: url.nullable(),
  productUrls: z.array(url).max(3), urlCount: z.number().int().nonnegative(),
}).strict();
const productRecord = z.object({
  source: z.enum(["json-ld", "shopify-catalog"]), url: nullableText(2048), name: nullableText(300),
  description: nullableText(2000), hasImage: z.boolean(), brand: nullableText(120), gtin: nullableText(32),
  mpn: nullableText(64), sku: nullableText(64), price: z.number().nonnegative().nullable(), currency: nullableText(8),
  availability: nullableText(120), ratingCount: z.number().nonnegative().nullable(), hasShipping: z.boolean(),
  hasReturnPolicy: z.boolean(), variants: z.number().int().nonnegative(),
}).strict();
const productPage = z.object({
  url, products: z.array(productRecord).max(20), jsonLdBlocks: z.number().int().nonnegative(),
  invalidBlocks: z.number().int().nonnegative(), priceVisible: z.boolean().nullable(), javascriptOnly: z.boolean(),
}).strict();
const status = z.enum(["pass", "review", "unknown", "info"]);
const shelfReport = z.object({
  checkVersion: z.literal("agent-shelf-readiness-v1"), storeUrl: url, platform: z.enum(["shopify", "unknown"]),
  agentAccess: z.array(z.object({ agent: z.string().max(40), operator: z.string().max(40), role: z.enum(["search", "user-fetch", "training"]),
    status, allowed: z.boolean().nullable(), evidence: z.string().max(400) }).strict()).max(20),
  findings: z.array(z.object({ id: z.string().max(40), label: z.string().max(120), status, evidence: z.string().max(600), action: z.string().max(600) }).strict()).max(12),
  products: z.array(z.object({ url: nullableText(2048), name: nullableText(300), source: z.enum(["json-ld", "shopify-catalog"]), readable: z.boolean(),
    checks: z.array(z.object({ id: z.string().max(40), label: z.string().max(80), required: z.boolean(), present: z.boolean(), why: z.string().max(200) }).strict()).max(16),
    requiredMissing: z.number().int().nonnegative() }).strict()).max(9),
  catalog: z.object({ products: z.number().int().nonnegative(), variants: z.number().int().nonnegative(),
    missingDescription: z.number().int().nonnegative(), missingImage: z.number().int().nonnegative(), missingType: z.number().int().nonnegative(),
    variantsMissingBarcode: z.number().int().nonnegative(), variantsMissingSku: z.number().int().nonnegative(),
    sample: z.array(productRecord).max(3) }).strict().nullable(),
  fixes: z.array(z.object({ id: z.string().max(40), priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    title: z.string().max(160), detail: z.string().max(400), affects: z.string().max(160) }).strict()).max(24),
  limitations: z.array(z.string().max(400)).max(16),
}).strict();
const textResource = z.object({ status: z.number().int().min(200).max(599).nullable(), text }).strict();

export const jobSchemas = {
  home: z.object({ html: text, url, xRobotsTag: z.string().max(16384) }).strict(),
  "store-sitemap": z.object({ sitemap: textResource, origin: url }).strict(),
  "store-page": z.object({ html: text, url }).strict(),
  "store-report": z.object({
    storeUrl: url, platform: z.enum(["shopify", "unknown"]), robots: textResource, productPath: z.string().max(2048),
    sitemap: sitemapSummary.nullable(), pages: z.array(productPage).max(3), catalog: textResource.nullable(),
    origin: url, limitations: z.array(z.string().max(400)).max(8),
  }).strict(),
  discover: z.object({ robots: resource, origin: url, pageUrl: url }).strict(),
  auxiliary: z.object({ robots: resource, sitemap: resource, url }).strict(),
};
const finding = z.object({ id: z.enum([...homeCodes, ...auxiliaryCodes]), status: z.enum(["pass", "review", "unknown"]) }).strict();
const findings = codes => z.array(finding).length(codes.length).refine(items =>
  new Set(items.map(item => item.id)).size === codes.length && items.every(item => codes.includes(item.id)));
const warning = z.enum(["javascript_content_unexamined", "structured_data_depth_limit", "robots_uninterpretable", "sitemap_uninterpretable"]);
export const resultSchemas = {
  "store-sitemap": sitemapSummary,
  "store-page": productPage,
  "store-report": shelfReport,
  home: z.object({ findings: findings(homeCodes), warnings: z.array(warning).max(3) }).strict(),
  discover: z.object({ url, declared: z.boolean(), ignored: z.number().int().nonnegative().max(1048576),
    findings: findings(["oai-searchbot", "googlebot"]), warnings: z.array(warning).max(3) }).strict(),
  auxiliary: z.object({ findings: findings(auxiliaryCodes), warnings: z.array(warning).max(3) }).strict(),
};

export function isTextResource(resource, kind) {
  if (resource.status === 404 && kind !== "home") return true;
  if (resource.status === null || resource.status < 200 || resource.status >= 300) return false;
  const type = resource.contentType.toLowerCase();
  const charset = /charset\s*=\s*"?([^;"\s]+)/i.exec(type)?.[1];
  if (charset && !["utf-8", "utf8", "us-ascii"].includes(charset)) return false;
  const mime = type.split(";", 1)[0].trim();
  if (kind === "home") return resource.text.trim().length > 0 &&
    (["text/html", "application/xhtml+xml"].includes(mime) || (!mime && /^\s*(?:<!doctype\s+html|<html\b)/i.test(resource.text)));
  if (kind === "robots") return (!mime || mime === "text/plain") && !/^\s*</.test(resource.text);
  return !mime || ["application/xml", "text/xml", "text/plain"].includes(mime);
}
