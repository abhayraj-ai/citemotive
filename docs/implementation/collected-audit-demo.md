# Collected website audit and isolated-analysis demonstration

Updated 2026-09-23 (America/Toronto). Local implementation under DEC-013 / [AMEND-002](../architecture/audit-transport-proposal.md), building on the [bounded transport](bounded-audit-transport.md). This proves a controlled collection-and-analysis slice, not a live service, customer outcome or completed company.

Follow-up: the [local signed execution protocol](../architecture/audit-execution-protocol.md) now wraps this collector with authentication and durable local replay/workload admission. Its ingress/client/persistence integration and hosted protocol acceptance remain pending; the 133-test count below is this collector milestone's historical snapshot.

## Computed example

The existing fictional FlowLedger before/after source was served by disposable local HTTPS fixtures and collected through the new transport and analysis workers. The fixture hostname is mapped to the local server only inside the disclosed test harness; no real company/domain is scanned.

| Observation | Before source | After source |
| --- | --- | --- |
| Homepage | HTTP 200 | HTTP 200 |
| Robots file | HTTP 200, disallow rule | HTTP 200, allow rule |
| Selected sitemap | HTTP 404 | HTTP 200, recognizable sitemap markup |
| Resources fetched | Exactly 3 | Exactly 3 |
| Technical checks passing | 1 of 11 | 11 of 11 |
| Other check states | 10 review, 0 unknown | 0 review, 0 unknown |
| Collection result | Complete | Complete |
| AI recommendations, reach or conversions | Not measured | Not measured |

“Complete” means all eleven scoped checks reached a result; it does not mean a site is optimally configured. The before fixture's single passing check is its primary heading. These counts are recomputed from source through collection and worker analysis, not supplied as input scores. The test verifies the exact six-request inventory across both versions and that returned reports contain no copied product prose.

The website's existing `/demo` remains an interactive direct-fixture demonstration of the same example. **This turn did not replace that page with the Node collector or publish a new site version.** A controlled collection-backed demonstration can be connected to the website once the service protocol/app adapter and UI evidence presentation are ready; it must remain visibly synthetic.

## Collector boundary

`services/audit-executor/collect-website.mjs` exposes internal `collectWebsite(publicHttpsOrigin, options?)`. Inputs reject paths, queries, credentials, literal/private destinations and unrecognized configuration. The configurable time limits may only shorten the existing 20-second scan and five-second request bounds; worker analysis defaults to at most two seconds per job.

The collector:

1. Fetches the homepage through the bounded transport and records its actual final URL/status/time plus successful redirect history.
2. Analyzes successful, interpretable static HTML in a worker before attempting optional resources, preserving completed homepage checks if later work fails.
3. Fetches `/robots.txt` from the **final homepage origin**, not the original host after a cross-origin redirect. A worker evaluates its rules for the final page path and selects the first eligible absolute same-origin HTTPS sitemap declaration, otherwise `/sitemap.xml`. Invalid/off-origin declarations are ignored with a limitation, not fetched.
4. Preserves completed robots findings before the sitemap request. A later timeout cannot erase earlier completed checks, including when only the robots checks supplied useful evidence.
5. Attempts at most one sitemap. Never follows sitemap-index entries, product links, scripts, images or XML entities. All actual requests and redirect hops use the same destination policy and budgets.
6. Returns a bounded allowlisted internal result: requested/final website URL, check version `bounded-technical-v1`, timestamp, complete/partial state, known check IDs/statuses with source-role references, three resource provenance records, authored limitations and collection usage. No raw HTML, title/description snippets, arbitrary worker explanations, cookies or secrets are returned.

Resource provenance distinguishes fetched HTTP responses from unavailable or unattempted resources. A failed request has no invented final URL/status/timestamp. A fetched-but-uninterpretable resource retains the real HTTP status while its relevant findings remain unknown. Redirects are recorded only for successfully completed logical resources; failed redirect chains are not fabricated.

Useful completed checks produce a partial result when other work is unavailable. If none completes, collection rejects with unavailable/timeout rather than a success report. Unsafe actual destinations reject the audit; explicit caller cancellation is never translated into partial success. A 404 robots response means no rules were observed in that file, not proven crawler access. A missing sitemap is a review item, not evidence that indexing or AI recommendations failed.

No persistence or public API adapter was changed. The existing atomic creation service remains explicitly synthetic; this collector is not quietly substituted into it. Authentication, idempotency, quotas and durable writes must be connected through the separately reviewed internal service boundary before live operation.

## Isolated static analysis

`analysis-contract.mjs` defines strict job/result shapes. `isolated-analysis.mjs` starts a fixed `analysis-worker.mjs` with bounded strings, a private empty environment, explicit Node arguments and no caller-selected script/module. The parent validates returned check IDs/statuses, discards worker diagnostics and awaits termination after success, failure, deadline or cancellation.

Each worker has a two-second maximum (or remaining scan time), a 48 MiB old-generation limit, an 8 MiB young-generation limit and a 2 MiB stack limit. Those are JavaScript engine limits, **not an OS security sandbox or a complete native-memory cap**. The service still needs process/container memory and concurrency controls. Worker threads do not themselves revoke filesystem/network privileges; safety here also depends on reviewed trusted parsing code, which has no eval, browser, network fetch or XML external-resource resolver.

Input strings are bounded to 1 MiB UTF-8 per resource. JSON-LD nesting beyond 64 levels becomes unknown without discarding other homepage findings. Static extraction reuses the existing technical analyzer; page scripts are treated as text, never executed. A JavaScript-only empty shell leaves rendered-content checks unknown. Unsupported explicit text charsets/media types, denied resources and unrecognized sitemap markup likewise remain unknown.

Sitemap handling is a limited root/closing-tag heuristic, not full XML validation. DTD/entity declarations are rejected. Comments before a root or other legitimate markup variants may yield unknown. HTML/robots extraction is not a browser or standards-complete validator. Preserve these limitations in customer-facing explanations; do not market this as comprehensive technical SEO or AI visibility measurement.

## Verification evidence

`tests/audit-analysis.test.mjs` adds seven tests: real worker output allowlisting, sitemap selection/fallback, missing/denied/malformed/entity markup, JavaScript-only handling, deep JSON-LD, bounded job/config inputs and expensive-parse termination/cancellation. A deliberately expensive static parse hits its worker deadline while parent timers continue; a subsequent fresh worker succeeds.

Six collector scenarios extend `tests/audit-transport.test.mjs`: the computed before/after table; cross-origin homepage redirect and first eligible sitemap selection; optional denied/404 evidence; no sitemap recursion or entity resolution; no-useful/unsafe/cancelled refusal; and partial evidence after overall deadline or parser timeout. The tests inspect the actual local HTTP request inventory. The pre-existing DNS/TLS harness substitutions and hosted limitations remain as documented in [transport evidence](bounded-audit-transport.md).

Local verification on bundled Node v24.19.0:

- Full suite: **133 passing tests, zero failures/skips**.
- Type checking and production build pass; existing 19 routes and existing Vinext classification warning. New `.mjs` modules are runtime-tested, not included by the TS project's include pattern.
- No UI change, browser-verification claim, database migration, dependency change, customer scan, deployment, paid provider or outreach.

Node's [worker-thread documentation](https://nodejs.org/api/worker_threads.html) informed worker lifecycle/resource controls. The controlled tests above, not the documentation alone, establish this local evidence.

## Remaining work toward the product

Design and verify the authenticated versioned internal protocol, replay/concurrency/workload controls and safe response projection; connect it to the existing atomic save/retry lifecycle. Then expose a clearly labeled controlled collector demo and verify creation → saved result → inquiry in the browser. Hosted egress/IPv6/runtime verification, backup/retention/recovery acceptance, deployment/provider/budget approvals, business sender identity and launch/sales inputs remain outstanding. This local result is progress toward—not completion of—the end-to-end goal.
