#!/usr/bin/env node
// Local, founder-run Agent Shelf readiness scan of one public store.
//   node --experimental-strip-types scripts/scan-store.mjs https://store.example.com [--json]
// Uses the bounded "store" transport profile: at most eight requests to the
// store's own origin, public-address checks on every hop, 40-second deadline.
// Nothing is stored. Do not run it against a site you are not allowed to
// read, and keep scans infrequent: this is not a crawler.
import { collectStore } from "../services/audit-executor/collect-store.mjs";

const [input, flag] = process.argv.slice(2);
if (!input || (flag && flag !== "--json")) {
  console.error("Usage: node --experimental-strip-types scripts/scan-store.mjs <https://store-domain/> [--json]");
  process.exit(2);
}
const url = new URL(input.includes("://") ? input : `https://${input}`);
url.pathname = "/"; url.search = ""; url.hash = "";

try {
  const result = await collectStore(url.href);
  if (flag === "--json") { console.log(JSON.stringify(result, null, 2)); process.exit(0); }
  const r = result.report;
  const mark = { pass: "PASS", review: "FIX ", unknown: "??? ", info: "info" };
  console.log(`\nAgent Shelf readiness: ${r.storeUrl}  (platform: ${r.platform}, ${result.usage.resources} requests)\n`);
  for (const f of r.findings) console.log(`  [${mark[f.status]}] ${f.label}\n         ${f.evidence}`);
  console.log("\nAI crawlers on product pages:");
  for (const a of r.agentAccess) console.log(`  ${a.agent.padEnd(17)} ${a.role.padEnd(10)} ${a.allowed === null ? "unknown" : a.allowed ? "allowed" : "BLOCKED"}`);
  console.log(`\nSampled products: ${r.products.length}`);
  for (const p of r.products) {
    const missing = p.checks.filter(c => !c.present).map(c => c.label);
    console.log(`  - ${p.name ?? "(no product data)"}: ${missing.length ? "missing " + missing.join(", ") : "complete"}`);
  }
  console.log("\nFix queue:");
  if (!r.fixes.length) console.log("  none in this sample");
  for (const f of r.fixes) console.log(`  P${f.priority} ${f.title}  (${f.affects})`);
  console.log("\nLimits:");
  for (const l of r.limitations) console.log(`  - ${l}`);
} catch (error) {
  console.error(`Scan failed: ${error.code ?? error.name}`);
  process.exit(1);
}
