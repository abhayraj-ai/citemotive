import { z } from "zod";

import { homeCodes, auxiliaryCodes } from "../../lib/audit-execution-contract.ts";
export { homeCodes, auxiliaryCodes };
const text = z.string().max(1024 * 1024).refine(value => Buffer.byteLength(value) <= 1024 * 1024);
const url = z.string().url().max(2048);
const resource = z.object({
  status: z.number().int().min(200).max(599).nullable(), text,
  contentType: z.string().max(16384),
}).strict();
export const jobSchemas = {
  home: z.object({ html: text, url, xRobotsTag: z.string().max(16384) }).strict(),
  discover: z.object({ robots: resource, origin: url, pageUrl: url }).strict(),
  auxiliary: z.object({ robots: resource, sitemap: resource, url }).strict(),
};
const finding = z.object({ id: z.enum([...homeCodes, ...auxiliaryCodes]), status: z.enum(["pass", "review", "unknown"]) }).strict();
const findings = codes => z.array(finding).length(codes.length).refine(items =>
  new Set(items.map(item => item.id)).size === codes.length && items.every(item => codes.includes(item.id)));
const warning = z.enum(["javascript_content_unexamined", "structured_data_depth_limit", "robots_uninterpretable", "sitemap_uninterpretable"]);
export const resultSchemas = {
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
