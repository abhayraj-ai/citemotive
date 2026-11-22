import { z } from "zod";
import { executionResultSchema, executionResourceMetadataSchema, homeCodes } from "../audit-execution-contract.ts";
import { auditCheckCatalog, type AuditCheckCode } from "../public-audit-contract.ts";

export type AuditRow = { id: string; website_origin: string; status: string; checked_at: number; check_version: string; findings_json: string; limitations_json: string; expires_at: number };
const codes = Object.keys(auditCheckCatalog) as [AuditCheckCode, ...AuditCheckCode[]];
const finding = z.object({
  id: z.enum(codes), status: z.enum(["pass", "review", "unknown"]),
  label: z.string().max(200), category: z.enum(["Access", "Content", "Structure"]),
  evidence: z.string().max(2000), action: z.string().max(2000), resourceEvidence: executionResourceMetadataSchema,
}).strict();
const category = (id: string) => ["schema", "canonical"].includes(id) ? "Structure" : ["oai-searchbot", "googlebot", "indexing", "sitemap"].includes(id) ? "Access" : "Content";

// Only bounded metadata is retained, not remote text or full redirect trails.
export function collectedAuditRow(id: string, input: z.infer<typeof executionResultSchema>): AuditRow {
  const result = executionResultSchema.parse(input), checkedAt = Date.parse(result.checkedAt);
  const findings = result.findings.map(item => {
    const source = result.sources.find(source => source.role === item.source)!;
    const { redirects: _redirects, ...resourceEvidence } = source;
    return { id: item.id, status: item.status, label: auditCheckCatalog[item.id][0], category: category(item.id),
      evidence: item.status === "unknown" ? "This technical check could not be verified." : `Computed from the ${source.role} response (HTTP ${source.httpStatus}). This is not a measure of reach.`,
      action: auditCheckCatalog[item.id][1], resourceEvidence };
  });
  return { id, website_origin: result.websiteUrl, status: result.status, checked_at: checkedAt, check_version: result.checkVersion,
    findings_json: JSON.stringify(findings), limitations_json: JSON.stringify(result.limitations), expires_at: checkedAt + 90 * 86400000 };
}

// Revalidate saved metadata independently. Stored labels/actions never become
// the public explanatory copy; only known check IDs and validated facts do.
export function readCollectedFindings(row: AuditRow) {
  const findings = z.array(finding).length(11).parse(JSON.parse(row.findings_json));
  const fail = () => { throw new Error("Inconsistent collected audit metadata"); };
  if (new Set(findings.map(item => item.id)).size !== 11 || !findings.some(item => item.status !== "unknown") ||
      (row.status === "partial") !== findings.some(item => item.status === "unknown")) fail();
  const sources = new Map<string, z.infer<typeof executionResourceMetadataSchema>>();
  for (const item of findings) {
    const source = item.resourceEvidence;
    const expected = (homeCodes as readonly string[]).includes(item.id) ? "homepage" : item.id === "sitemap" ? "sitemap" : "robots";
    if (source.role !== expected || (source.observedAt && Date.parse(source.observedAt) > row.checked_at)) fail();
    if (item.status !== "unknown" && (source.outcome !== "fetched" || !((source.httpStatus! >= 200 && source.httpStatus! < 300) || (expected !== "homepage" && source.httpStatus === 404)))) fail();
    if (sources.has(expected) && JSON.stringify(sources.get(expected)) !== JSON.stringify(source)) fail();
    sources.set(expected, source);
  }
  const home = sources.get("homepage")!, robots = sources.get("robots")!, sitemap = sources.get("sitemap")!;
  if (home.outcome !== "fetched" || home.requestedUrl !== row.website_origin || !home.url) fail();
  const finalOrigin = new URL(home.url!).origin;
  if ((robots.requestedUrl && robots.requestedUrl !== new URL("/robots.txt", finalOrigin).href) ||
      (sitemap.requestedUrl && new URL(sitemap.requestedUrl).origin !== finalOrigin)) fail();
  return findings;
}
