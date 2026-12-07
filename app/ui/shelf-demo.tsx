"use client";
import { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { scanFixture } from "@/lib/agent-shelf/scan-fixture";
import { beforeStore, afterStore } from "@/lib/agent-shelf/fixtures";
import type { ShelfReport, Status } from "@/lib/agent-shelf/readiness";

const reports = { before: scanFixture(beforeStore), after: scanFixture(afterStore) };
type Variant = keyof typeof reports;

const statusLabel: Record<Status, string> = { pass: "Pass", review: "Needs work", unknown: "Unknown", info: "Your choice" };
const roleLabel = { search: "AI search", "user-fetch": "On user request", training: "Model training" } as const;

function Badge({ status }: { status: Status }) {
  return <span className={`finding-status status-${status === "info" ? "unknown" : status}`}>{statusLabel[status]}</span>;
}

function Summary({ report }: { report: ShelfReport }) {
  const passing = report.findings.filter(f => f.status === "pass").length;
  const complete = report.products.filter(p => p.requiredMissing === 0).length;
  return <section className="demo-summary" aria-label="Readiness summary">
    <div><span>STORE CHECKS</span><strong>{passing} <small>/ {report.findings.length}</small></strong><p>pass</p></div>
    <div><span>PRODUCTS AGENT-READY</span><strong>{complete} <small>/ {report.products.length}</small></strong><p>sampled products with every required attribute</p></div>
    <div className="demo-unmeasured"><span>SHELF SHARE</span><strong>Not measured here</strong><p>How often agents recommend the store needs repeated AI-answer sampling</p></div>
  </section>;
}

function ReportView({ report }: { report: ShelfReport }) {
  return <>
    <Summary report={report} />
    <h2 className="shelf-heading">Store checks</h2>
    <div className="finding-list">{report.findings.map(f => <article className="finding" key={f.id}>
      <div className="finding-heading"><h3>{f.label}</h3><Badge status={f.status} /></div>
      <p>{f.evidence}</p>
      <details><summary>What to do</summary><p>{f.action}</p></details>
    </article>)}</div>

    <h2 className="shelf-heading">Which AI crawlers may read product pages</h2>
    <div className="shelf-table-wrap"><table className="shelf-table">
      <caption className="sr-only">AI crawler access from robots.txt</caption>
      <thead><tr><th scope="col">Crawler</th><th scope="col">Used for</th><th scope="col">Allowed</th><th scope="col">Assessment</th></tr></thead>
      <tbody>{report.agentAccess.map(a => <tr key={a.agent}>
        <th scope="row">{a.agent} <small>{a.operator}</small></th><td>{roleLabel[a.role]}</td>
        <td>{a.allowed === null ? "Unknown" : a.allowed ? "Yes" : "No"}</td><td><Badge status={a.status} /></td>
      </tr>)}</tbody>
    </table></div>
    <p className="shelf-note">Blocking training crawlers is a business choice and is never counted against the store. On-request fetchers from OpenAI and Perplexity may not follow robots.txt.</p>

    <h2 className="shelf-heading">Sampled products</h2>
    <div className="shelf-table-wrap"><table className="shelf-table shelf-products">
      <caption className="sr-only">Product attribute completeness</caption>
      <thead><tr><th scope="col">Attribute</th>{report.products.map((p, i) => <th scope="col" key={i}>{p.readable ? p.name ?? "Unnamed product" : <>No readable product data<small>{p.url ? new URL(p.url).pathname : ""}</small></>}</th>)}</tr></thead>
      <tbody>{(report.products[0]?.checks ?? []).map((c, row) => <tr key={c.id}>
        <th scope="row">{c.label}{c.required ? "" : <small> recommended</small>}</th>
        {report.products.map((p, i) => <td key={i}>{p.checks[row].present ? <span className="shelf-yes">✓ Present</span> : <span className="shelf-no">✗ Missing</span>}</td>)}
      </tr>)}</tbody>
    </table></div>
    {report.products.some(p => !p.readable) && <p className="shelf-note">Pages marked “No readable product data” have no schema.org Product markup in the HTML the server sends, so an agent reading them sees no price, stock or identifiers.</p>}

    <h2 className="shelf-heading">Fix queue</h2>
    {report.fixes.length === 0 ? <p className="shelf-note">No readiness fixes found in this sample.</p> :
      <ol className="shelf-fixes">{report.fixes.map(f => <li key={f.id}>
        <span className="finding-category">PRIORITY {f.priority}</span><h3>{f.title}</h3><p>{f.detail}</p><p className="shelf-affects">Affects: {f.affects}</p>
      </li>)}</ol>}

    <details className="shelf-limits"><summary>What this scan does not show</summary><ul>{report.limitations.map(l => <li key={l}>{l}</li>)}</ul></details>
  </>;
}

export function ShelfDemo() {
  const [variant, setVariant] = useState<Variant>("before");
  return <>
    <div className="evidence-notice"><strong>Fictional store · not a customer result</strong><p>Lumen &amp; Pine is invented. The scan below runs the same analysis code as a live readiness scan, over included fixtures. No website or AI assistant is contacted.</p></div>
    <Tabs value={variant} onValueChange={v => { if (v === "before" || v === "after") setVariant(v); }}>
      <TabsList aria-label="Store version"><TabsTrigger value="before">Before fixes</TabsTrigger><TabsTrigger value="after">After fixes</TabsTrigger></TabsList>
      {(["before", "after"] as const).map(v => <TabsContent value={v} key={v}><ReportView report={reports[v]} /></TabsContent>)}
    </Tabs>
  </>;
}
