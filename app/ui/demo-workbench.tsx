"use client";
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { analyzeHtml } from "@/lib/audit-core";
import { demoFixtures, demoOrigin, demoVersion, demoChanges, type DemoVariant } from "@/lib/demo-fixtures";

function evaluate(variant: DemoVariant) {
  const f = demoFixtures[variant];
  return analyzeHtml(f.html, { status: 200, text: f.robots }, { status: f.sitemapStatus, text: f.sitemap }, demoOrigin);
}
const findings = { before: evaluate("before"), after: evaluate("after") };
export function DemoWorkbench() {
  const [variant, setVariant] = useState<DemoVariant>("before");
  const [run, setRun] = useState(0);
  const [results, setResults] = useState(findings);
  const count = (v: DemoVariant) => results[v].filter(f => f.status === "pass").length;
  const f = demoFixtures[variant];
  function rerun() { setResults({ before: evaluate("before"), after: evaluate("after") }); setRun(n => n + 1); }
  return <>
    <div className="evidence-notice"><strong>Controlled demo · not a customer result</strong><p>No live website or AI queries. Technical passes do not prove increased recommendations, visits, leads, or revenue.</p></div>
    <div className="demo-toolbar"><div><h2>Same checks. Two source versions.</h2><p>The counts are not an AI visibility score.</p></div><Button onClick={rerun} variant="outline">Run checks again</Button></div>
    <section className="demo-summary" aria-label="Computed technical results">
      <div><span>BEFORE</span><strong>{count("before")} <small>/ {findings.before.length}</small></strong><p>technical checks pass</p></div>
      <div><span>AFTER</span><strong>{count("after")} <small>/ {findings.after.length}</small></strong><p>technical checks pass</p></div>
      <div className="demo-unmeasured"><span>BUSINESS OUTCOMES</span><strong>Not measured</strong><p>AI recommendations · visits · qualified leads</p></div>
    </section>
    <p className="demo-run-status" aria-live="polite">{run ? `Checks rerun ${run} ${run === 1 ? "time" : "times"}. Results recalculated from both fixtures.` : "Results calculated from the included fixtures."}</p>
    <Tabs value={variant} onValueChange={v => { if (v === "before" || v === "after") setVariant(v); }}>
      <TabsList aria-label="Source version"><TabsTrigger value="before">Before improvements</TabsTrigger><TabsTrigger value="after">After improvements</TabsTrigger></TabsList>
      {(["before", "after"] as const).map(v => <TabsContent value={v} key={v}><div className="finding-list">{results[v].map(finding => <article className="finding" key={finding.id}><div className="finding-heading"><div><span className="finding-category">{finding.category}</span><h3>{finding.label}</h3></div><span className={`finding-status status-${finding.status}`}>{finding.status === "pass" ? "Pass" : finding.status === "review" ? "Review" : "Unknown"}</span></div><p>{finding.evidence}</p><details><summary>What this means and what to do</summary><p>{finding.action}</p></details></article>)}</div></TabsContent>)}
    </Tabs>
    <section className="demo-changes"><h2>Three focused improvements</h2><div className="steps-grid">{demoChanges.map((c, i) => <article className="step" key={c.title}><span className="finding-category">CHANGE {i + 1}</span><h3>{c.title}</h3><p>{c.detail}</p></article>)}</div></section>
    <section className="demo-source"><div className="demo-toolbar"><div><h2>Nothing behind a black box.</h2><p>Inspect the exact {variant} inputs. Fixture: {demoVersion}.</p></div><a className="text-link" href={`/api/demo/${variant}`}>Download source bundle</a></div><details><summary>Homepage HTML</summary><pre>{f.html}</pre></details><details><summary>robots.txt</summary><pre>{f.robots}</pre></details><details><summary>Sitemap · fixture HTTP {f.sitemapStatus}</summary><pre>{f.sitemap}</pre></details></section>
    <section className="demo-next"><h2>What would prove increased reach?</h2><p>A real pilot needs customer-agreed buyer questions, dated observations from named platforms, approved page changes, repeat measurements under disclosed conditions, and separately sourced referral and lead data. Before-and-after correlation alone is not proof of causation.</p><p>That evidence has not been collected for this fictional product. We will not replace it with invented model responses or a fabricated case study.</p><div className="demo-actions"><Link href="/methodology" className="text-link">Read the measurement method</Link><Link href="/inquire" className="text-link">Review the pilot scope</Link></div></section>
  </>;
}
