"use client";
import { useEffect, useState } from "react";
import { OperatorWorkspace } from "./operator-workspace";

export function DemoWorkspace() {
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("Checking the local fictional workspace…");
  useEffect(() => {
    const controller = new AbortController();
    async function check() {
      try {
        const response = await fetch("/api/demo/workspace/me", { cache: "no-store", signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]) });
        if (!response.ok || response.headers.get("x-citemotive-demo") !== "isolated-synthetic") throw new Error("Local demo unavailable");
        if (!controller.signal.aborted) { setReady(true); setMessage(""); }
      } catch {
        if (!controller.signal.aborted) setMessage("This workspace is available in the dedicated local preview only. No live operator access or customer intake has been enabled.");
      }
    }
    void check();
    return () => controller.abort();
  }, []);
  return <>
    <div className="evidence-notice demo-workspace-notice"><strong>Fictional, disposable records only.</strong><p>Act as a test operator. No real agreements, email, payment or publication. Use invented information; stopping this preview removes its records.</p></div>
    <details className="demo-workspace-help"><summary>How to continue the pilot</summary><p>Select the inquiry saved by the audit demo, qualify it, and create a draft pilot. Record a fictional engagement agreement and exactly 25 agreed buyer questions to activate delivery. Then record evidence, save a report, review it, and create a local access link. Nothing is sent automatically.</p></details>
    <nav className="journey-links" aria-label="Workspace demo navigation"><a className="text-link" href="/demo/journey">Back to the audit and inquiry</a><a className="text-link" href="/demo/report">See an illustrative finished report</a></nav>
    {message ? <p role="status" aria-live="polite">{message}</p> : null}
    {ready ? <OperatorWorkspace mode="demo" /> : null}
  </>;
}
