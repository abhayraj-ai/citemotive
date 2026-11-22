# Controlled collection → saved audit → inquiry

2026-09-23. Local implementation under DEC-012/DEC-013, using the existing approved application/database model. This extends [execution recovery](../architecture/audit-execution-recovery.md), not its authority: no customer-site scan, hosted activation, deployment, spending or existing-database migration.

## Application integration

`handleAuditCreation` now accepts a separate `isolated-local` execution-client context alongside the existing synthetic-fixture mode. No active public route imports this handler: public POST remains HTTP 503 and its published runtime contract still reflects that. The new mode is exercised only by controlled tests.

Input validation, quotas, request-body fingerprint, 24-hour idempotency expiry and fenced reservations stay unchanged. After reservation, the local mode calls the durable coordinator. It uses the checkpoint's original audit ID, actual check time and validated result; a retry never silently prepares another network attempt.

The final atomic batch writes the saved audit, one creation event and the completed public receipt. In addition to the lease/generation/expiry and deletion guards, it requires the exact previously acknowledged result checkpoint and planned audit ID. The completed public receipt replaces the private checkpoint. Failure before the final batch leaves the checkpoint recoverable; a lost acknowledgment after commit leaves the exact public receipt recoverable. A lost service result stays uncertain, with no report and no automatic replacement scan. Existing quotas still apply to retries, so recovery may require waiting for the next allowance window.

## Stored evidence and public projection

`collected-audit-storage.ts` stores eleven known findings in the existing `findings_json` array. Each includes authored label/category/evidence/action fields for compatibility with operator report selection, plus strict resource metadata: role, requested URL, final URL, HTTP status, observed time and fetched/unavailable/not-attempted outcome. No new table or column is needed.

Collected findings use `bounded-technical-v1`. Saved reads validate that version's complete check inventory, source roles, repeated metadata consistency, eligible response status for completed checks, time ordering, homepage origin and final-origin auxiliary targets. The public projection regenerates explanatory copy from the known catalog; arbitrary stored descriptions do not become public explanations.

Fetched findings show their actual resource URL, HTTP status and observation time. Unfetched findings remain unknown with a null HTTP status; the existing public schema requires a URL/time, so they use the intended target or homepage fallback and audit-completion time, explicitly described as **not** a verified response. Legacy synthetic records retain their previous null-status/homepage-evidence disclosure.

The saved 90-day report retains metadata, not remote bodies or full redirect trails. A pending execution checkpoint can retain the validated redirect trail for its existing 24-hour retry window; it is replaced by the public receipt on successful finalization. The collector's limitations are retained internally. The public maximum of 25 limitations is preserved; if extra authored caveats require shortening the display, an explicit omission notice is included.

## Verification evidence

The dedicated collected-creation suite contributes nine tests including its parent. It uses the real signed HTTP adapter/client and disposable D1, with synthetic collector results, and verifies:

- Creation, fresh saved reads and exact replay with per-resource evidence and no checkpoint leakage.
- Failed final commit followed by same-ID recovery without another HTTP execution.
- Lost commit acknowledgment followed by the exact persisted receipt.
- Consumed/lost service response remains uncertain on same-key retry.
- Changed lease generation or changed checkpoint rolls back the entire report/event/receipt batch.
- Authorized deletion racing finalization blocks both the initial save and later retry.
- Partial/unfetched evidence, malformed stored facts and bounded limitation display.
- Database-runtime restart followed by successful final-save recovery without another scan.

The separate controlled DNS/TLS suite adds an integrated case using the **actual collector, parser workers, signed HTTP service/client, application handler and disposable D1**. It creates and reads fictional before/after audits with **1/11 → 11/11** passing checks, then retries each request with no additional target fetch. A third redirected fixture saves the actual final homepage and auxiliary URLs. Each saved audit is attached to a synthetic inquiry and becomes selectable through the existing operator audit-evidence reader. Three audit records and three creation events are asserted; target inventory is exactly three resources per ordinary fixture and four requests for the redirected fixture. The ambient proxy trap receives no traffic and target sockets close.

This harness keeps its test-only checked-IP → localhost mapping and temporary CA inside test code; no external customer destination is contacted. The result demonstrates technical checking and application integration, **not** indexing, AI recommendations, visits, leads, revenue or causal reach improvement.

Full regression: **189 tests passed, zero failures/skips**, bundled Node v24.19.0. Type checking and production build pass. OpenAPI success data is checked against its named `PublicAudit` schema; local success is not misrepresented as an activated public POST endpoint. No UI changed or new browser journey was verified in this milestone. All temporary services/databases are cleaned up.

## Next work and remaining gates

The subsequent [website journey](website-audit-journey.md) demonstrates fixed-fixture creation → saved audit → fictional inquiry, including browser retry/reload and mobile checks. It does not run the network collector from visitor input. Keep arbitrary visitor scans disabled until hosted ingress, identity, budgets, transport/service operation, recovery/erasure and launch approvals are verified. The complete product, company, customer proof and launch remain unfinished.
