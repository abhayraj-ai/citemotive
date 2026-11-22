import { z } from "zod";

export const executionPath = "/internal/v1/audits";
export const homeCodes = ["indexing", "title", "description", "h1", "text", "product-links", "schema", "canonical"] as const;
export const auxiliaryCodes = ["oai-searchbot", "googlebot", "sitemap"] as const;
// Syntax only; the Node executor separately validates DNS and sockets.
function destinationUrl(value: string): URL {
  const u = new URL(value);
  if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash || u.hostname.length > 253 ||
    !/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(u.hostname) ||
    /\.(local|internal|localhost|test|invalid|example|onion|arpa|home|lan)$/.test(u.hostname)) throw new Error("Unsupported URL");
  return u;
}
const id = z.string().regex(/^[a-f0-9]{32}$/);
const url = z.string().max(2048).refine(value => { try { return destinationUrl(value).href === value; } catch { return false; } });
const role = z.enum(["homepage", "robots", "sitemap"]);
const instant = z.string().datetime();
export const executionInputSchema = z.object({
  version: z.literal("audit-execution-v1"), requestId: id,
  websiteUrl: url.refine(value => { try { const parsed = new URL(value); return parsed.pathname === "/" && !parsed.search; } catch { return false; } }),
  expiresAt: z.number().int().positive().safe(),
}).strict();
const redirect = z.object({ from: url, to: url, httpStatus: z.union([z.literal(301), z.literal(302), z.literal(303), z.literal(307), z.literal(308)]) }).strict();
const resourceMetadata = z.object({
  role, requestedUrl: url.nullable(), url: url.nullable(), httpStatus: z.number().int().min(200).max(599).nullable(),
  observedAt: instant.nullable(), outcome: z.enum(["fetched", "unavailable", "not_attempted"]),
}).strict();
function checkResourceMetadata(value: z.infer<typeof resourceMetadata>, ctx: z.RefinementCtx) {
  const issue = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent resource evidence" });
  if (value.outcome === "fetched") {
    if (!value.requestedUrl || !value.url || !value.httpStatus || !value.observedAt) issue();
  } else if (value.url !== null || value.httpStatus !== null || value.observedAt !== null ||
      (value.outcome === "unavailable" && !value.requestedUrl)) issue();
}
export const executionResourceMetadataSchema = resourceMetadata.superRefine(checkResourceMetadata);
const source = resourceMetadata.extend({ redirects: z.array(redirect).max(3) }).strict().superRefine((value, ctx) => {
  checkResourceMetadata(value, ctx);
  const issue = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent resource evidence" });
  if (value.outcome === "fetched") {
    if (!value.requestedUrl || !value.url || !value.httpStatus || !value.observedAt) { issue(); return; }
    let current = value.requestedUrl;
    for (const hop of value.redirects) { if (hop.from !== current) issue(); current = hop.to; }
    if (current !== value.url) issue();
  } else if (value.redirects.length) issue();
});
const codes = [...homeCodes, ...auxiliaryCodes] as const;
export const executionResultSchema = z.object({
  websiteUrl: url, finalUrl: url, checkVersion: z.literal("bounded-technical-v1"), checkedAt: instant,
  status: z.enum(["complete", "partial"]),
  findings: z.array(z.object({ id: z.enum(codes), status: z.enum(["pass", "review", "unknown"]), source: role }).strict()).length(11),
  sources: z.array(source).length(3), limitations: z.array(z.string().min(1).max(2000)).max(25),
  usage: z.object({ resources: z.number().int().min(1).max(3), requests: z.number().int().min(1).max(12), decodedBytes: z.number().int().nonnegative().max(4 * 1024 * 1024) }).strict(),
}).strict().superRefine((value, ctx) => {
  const issue = () => ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Inconsistent audit evidence" });
  if (new Set(value.findings.map(item => item.id)).size !== 11 || new Set(value.sources.map(item => item.role)).size !== 3) issue();
  for (const item of value.findings) if (item.source !== ((homeCodes as readonly string[]).includes(item.id) ? "homepage" : item.id === "sitemap" ? "sitemap" : "robots")) issue();
  if (!value.findings.some(item => item.status !== "unknown")) issue();
  if ((value.status === "partial") !== value.findings.some(item => item.status === "unknown")) issue();
  const home = value.sources.find(item => item.role === "homepage");
  if (home?.outcome !== "fetched" || home.requestedUrl !== value.websiteUrl || home.url !== value.finalUrl) issue();
  try {
    const finalOrigin = new URL(value.finalUrl).origin;
    const robots = value.sources.find(item => item.role === "robots"), sitemap = value.sources.find(item => item.role === "sitemap");
    if (robots?.requestedUrl && robots.requestedUrl !== new URL("/robots.txt", finalOrigin).href) issue();
    if (sitemap?.requestedUrl && new URL(sitemap.requestedUrl).origin !== finalOrigin) issue();
  } catch { issue(); }
  for (const item of value.findings) if (item.status !== "unknown") {
    const evidence = value.sources.find(source => source.role === item.source);
    if (evidence?.outcome !== "fetched" || !((evidence.httpStatus !== null && evidence.httpStatus >= 200 && evidence.httpStatus < 300) ||
        (item.source !== "homepage" && evidence.httpStatus === 404))) issue();
  }
  if (value.sources.some(item => item.observedAt && Date.parse(item.observedAt) > Date.parse(value.checkedAt))) issue();
});
