# Implementation and verification plan

Version: 0.1. Prepared: 2026-09-23.

Status: **Approved — implementation in progress (DEC-012).** The founder subsequently authorized autonomous execution and website demos. Historical approval-request language below describes the original proposal; DEC-012 supersedes routine approval pauses. Milestones are not complete merely because the plan is approved. The design baseline is the approved [PRD](product-requirements.md), [HLD](architecture/hld.md), [API](architecture/api-design.md), [database](architecture/database-design.md), [LLD](architecture/lld.md), [UX](ux-design.md), and [AMEND-001](architecture/report-access-amendment.md). Effective API/DB/LLD v0.2 means base v0.1 plus the approved amendment.

Execution evidence: [baseline and capability register](implementation/baseline.md). Build persistence in additive slices; the first inquiry slice does not replace or reduce the approved 23-table target. Live customer intake and arbitrary-site scans remain disabled until their environment-specific controls are verified.

## Approval requested

Authorize the **local implementation and synthetic-data verification** described here, proceeding through the milestones without asking again for ordinary in-scope file edits or test runs. This would be the approval that resumes coding. It is not a launch, provider, spending, sales, or real-customer-data approval.

| Included if this plan is approved | Still requires separate approval |
| --- | --- |
| Modify the existing application and add local contract, service, UI, test, migration-source and documentation files | Public or private remote deployment; hosted preview publication |
| Run local builds, lint/type checks, unit/integration/browser tests and localhost previews | Activating remote infrastructure, identity providers, egress services, schedulers or backups |
| Create clearly isolated synthetic test databases and apply approved schema migrations only to those databases | Migrating, deleting, copying or restoring existing/unknown/real customer data |
| Reuse installed libraries; make necessary open-source development/test dependency changes after reviewing versions, licenses and install behavior | Paid services, purchases, domain registration, payment collection, model/search API usage |
| Inspect local adapters and official provider documentation; use mocked or isolated controlled test targets | Scanning arbitrary customer sites or running real customer workloads before operational readiness/authorization |
| Implement the documented UX using existing visual direction; present screenshots for final visual review | Material redesign, changed commercial claims, new product features, final privacy/legal publication |
| Record evidence, limitations and blocked checks in `docs/` | Git initialization, remote creation, commits/pushes, outreach or messages sent on the founder's behalf |

Sandbox/network permissions continue to apply. No system security settings, keychain trust, global tooling, or external accounts are changed as part of the local test setup. A dependency that brings a new external service or material privacy/cost tradeoff comes back for approval.

## Build strategy

Work inside the existing `answertrail/` application; do not scaffold another product, rename the directory, or replace unrelated user work. Inspect current changes and persistence locations first. Preserve unknown data and distinguish source generation from actually applying a migration.

Build small end-to-end slices with their tests, then continue to the next slice. Prefer the smallest implementation meeting the approved contract: one application, operator-assisted observations, no automated CMS writes, email, checkout, customer accounts, or AI collection.

Runtime-sensitive components use explicit adapters. Synthetic identity, network and recovery adapters are test-only and must be rejected in a production configuration. A working mock is never presented as a verified provider integration. Unresolved external capabilities should not stop independent local UI/domain work, but they prevent a production-ready claim.

## Milestones and exit evidence

| Milestone | Local deliverables | Required evidence before calling the milestone complete |
| --- | --- | --- |
| M0 — Baseline and feasibility | Inventory existing files/data; record baseline build/type/lint behavior; inspect actual adapter support; establish isolated test paths | Baseline failures distinguished from new defects; local guarded-batch proof; capability register identifies safe-fetch, ingress identity, authoritative reads and recovery gaps |
| M1 — Contracts and persistence | Machine-readable OpenAPI for effective v0.2, shared schemas, approved 23-table migration source, repositories, guarded writes, idempotency and quotas | Synthetic migration/constraint tests, explicit error schemas, stale-write rollback, competing retry leases, no private response leakage |
| M2 — Public audit and inquiry | Bounded input/fetch/check pipeline, public audit projection, saved report page, inquiry form/receipt, full loading/error states | Fixture-driven complete/partial/unavailable scans; input/SSRF/redirect/size/deadline tests; inquiry retry stores once; report refresh and expiry work locally |
| M3 — Operator delivery | Allowlist boundary and workspace; inquiry qualification; pilot setup; question revisions; observations; three improvement slots; approval/publication evidence; outcomes | Anonymous/non-allowlisted denial on every route; 25-question activation; same-pilot integrity; version/correction conflicts; exact-revision approvals |
| M4 — Reports and refreshable access | Calculation/projection, immutable snapshots, review/share/revoke flow, AMEND-001 session exchange/read/close | Browser full-refresh success; session/share expiry; cross-report rejection; CSRF tests; shared-device close; token/cookie redaction; stale-access rejection |
| M5 — Retention and recovery tooling | Bounded local maintenance commands, dry-run plans, deletion progress, synthetic independent recovery ledger, restore rehearsal | Fake-clock retention tests; no shared-inquiry over-deletion; interrupted erasure resumes safely; restored erased records/sessions stay inaccessible |
| M6 — Integrated handoff | Full local flow, responsive and accessibility checks, screenshots, final test report, local runbook, deployment-readiness checklist | Requirements traced to actual test evidence; remaining external/visual/legal blockers explicit; founder shown local result without remote publication |

M0 can prove only what the local adapter/test environment exposes. If safe destination enforcement or trusted identity cannot be established on the provisional host, prepare a scoped provider/design decision and leave that live capability disabled; do not quietly add infrastructure. Do not mark the complete MVP production-ready while a required capability remains unverified.

## Implementation details to settle within the approved design

- Maintain a mapping from every approved API endpoint to its schema, handler, authorization policy and tests. Include the session endpoints, metadata and idempotency exceptions added by AMEND-001.
- Write the approved schema with explicit composite relationships, uniqueness, NULL semantics and version guards. Keep migrations ordered/reviewable. Test `changes()` assertion behavior and full-batch rollback on the actual local binding, not only an unrelated SQL engine.
- Preserve the approved 20-second scan budget and separate bounded persistence work. Pure check logic uses fixture inputs; real-destination network behavior is verified only through controlled infrastructure or a later approved provider test.
- Build a reviewed technical-check catalog in `docs/`: exact checks, crawler/directive interpretation, evidence, limits, unknown cases and wording. Changes affecting the promised audit scope or meaning require approval before adoption.
- Keep authentication adapters distinct from authorization. A development login must never grant production operator access. Do not rely on a hidden page, unverified forwarding header, or mocked ingress for security claims.
- Keep report snapshots separate from access metadata and private evidence. Store only hashes for share/session secrets, never raw credentials in fixtures, logs, replay receipts or snapshots.
- Use the existing visual direction for implementation. Provide screenshots of desktop/mobile primary and error states for final review rather than treating documentation approval as pixel-level sign-off.

## Verification matrix

| Area | Required cases | Evidence type |
| --- | --- | --- |
| API contracts | Unknown fields, size/encoding limits, invalid IDs, status/error envelopes, route access classes | Automated contract tests against each handler |
| Public audit | Unsafe URLs/addresses, mixed DNS answers, rebinding, redirects, malformed documents, compressed/oversized responses, cancellation, partial evidence | Pure tests plus isolated transport tests; real transport proof separately labeled |
| Persistence | Create/save/reload, foreign keys, duplicate slots, stale ETags, zero-row guards, transaction failure, crash/retry lease takeover | Synthetic database integration tests with row/history assertions |
| Operator security | Anonymous, forged identity, inactive operator, cross-pilot nested IDs, missing/invalid CSRF, production mock rejection | Negative tests for every protected operation |
| Workflow | Exactly 25 agreed questions, up to three changes, new revision needs new approval, publication references matching approval, terminal pilot restrictions | Service/API tests through full lifecycle |
| Measurement | True/false/NULL, failed runs, supersession, zero denominator, changed conditions, overlapping outcome periods | Fixed fixtures with hand-checkable expected values |
| Report privacy | Allowlisted projection only, immutable snapshot, no internal notes/contacts/raw evidence, request/log redaction | Projection tests plus captured local response/log inspection |
| AMEND-001 | Fragment exchange, refresh, cookie flags/path, wrong report, expiry, revocation, CSRF, blocked cookies, lost response, multiple report tabs, close access | Browser + API + database tests using synthetic secrets |
| Retention | Audit 90 days; inquiry 180 days; pilot closure 12 months; raw response 90 days after closure; 24-hour sessions and cleanup | Injected-clock tests including month-end and shared-record dependencies |
| Recovery | Partial deletion, failed cleanup, restore of erased data/revoked shares/sessions, allowlist reconciliation | Synthetic drill with before/after evidence; not a production restore |
| UX/accessibility | Keyboard, focus, labels/errors, screen-reader status, contrast, reduced motion, 320/390 px and larger layouts, long text, loading/empty/error states | Automated checks plus manual browser review and screenshots |

Use local HTTPS when needed to test production cookie behavior without weakening Secure/HttpOnly/SameSite controls. Keep any test certificates/browser trust exceptions scoped to the disposable test context, never the operating system's trust store. If the available browser cannot support a faithful local check, record it as blocked and propose a separately approved verification environment.

Passing unit tests does not prove actual DNS connection enforcement, trusted hosted ingress, backup entitlement, browser compatibility, or WCAG conformance. Keep those claims tied to the correct test environment and evidence. Browser automation and framework-specific skills must be loaded when their execution is authorized and begins.

## Required end-to-end local demonstration

Using synthetic data only:

1. Run an audit against controlled fixture transport, view findings, and refresh the saved report.
2. Submit an inquiry; simulate a lost response/retry and confirm one saved inquiry and an honest receipt.
3. Sign in through an explicitly test-only identity, verify unauthorized denial, qualify the inquiry and create a draft pilot.
4. Record agreements and an agreed 25-question revision; activate the pilot and add sourced baseline observations.
5. Propose a change, record matching customer-approval evidence and publication evidence; demonstrate reapproval after a revision.
6. Add follow-up observations and separate sourced referral/lead outcomes, including unknowns.
7. Generate/review a snapshot, issue a link, open it in a separate browser context, refresh without login, and close/revoke access.
8. Advance the test clock and run scoped cleanup/restore tests showing that access cannot return after revocation or erasure.

The demonstration must visibly identify synthetic audit/identity/source data. It does not establish that real customers, payments, messages, recommendations or improvements exist.

## Provider and operating decisions still outstanding

Keep a capability register with `verified locally`, `verified on approved host`, `unverified`, or `blocked`, plus evidence and next decision for each item:

- Final runtime/database provider and region, plan/cost envelope and binding limits.
- A connection-safe public HTTP transport for SSRF defense. DNS preflight alone is not acceptable.
- Verified identity ingress/provider, direct-origin bypass prevention and operator bootstrap/revocation procedure.
- Authoritative access reads and supported guarded transaction behavior.
- Independent deletion/recovery ledger, actual backup retention/export/restore access, data location and encryption controls.
- Approved maintenance scheduler and restricted operational credentials.
- Final privacy/legal text, cookie disclosures, contracting identity, reply email, actual payment arrangement and launch audience.

No paid model/search/email/payment integrations are required for the local MVP. If any proposed change introduces them, explain the benefit, cost/privacy implications and changed scope before requesting approval. The provisional Sites/D1 direction is not a procurement decision.

## Change control and progress reporting

After this plan is approved, update the implementation gate and begin M0; do not treat approval of this draft as already received. Ordinary in-scope fixes and tests then proceed without repeating design approval requests. Stop the affected work and request approval if requirements, access boundaries, retention, provider costs, schema meaning or commercial commitments materially change. Continue independent approved work where possible.

Keep execution evidence under `docs/implementation/` as work occurs: baseline/capability register, milestone notes, requirement-to-test mapping, test results, visual review links, and local operation/recovery instructions. Do not prefill passing results. Report exact commands, environment, date, passed/failed/skipped checks and reasons. Redact synthetic access secrets too; never commit a real credential or customer record.

Preserve user edits and unknown database state. No destructive resets or broad deletion commands. Disposable test cleanup is limited to validated test-owned paths; never run a migration against a production/unknown binding because it is the default configuration. Git setup remains a separate decision under the existing approval process.

## Completion and handoff

Local implementation is complete only when the approved flows and required local checks work, known failures are resolved or explicitly documented as blockers, and the founder can inspect the local application. The final report distinguishes:

- Implemented and verified locally with synthetic data.
- External capabilities not yet verified or approved.
- Items requiring visual/privacy/provider decisions before launch.

If a required feature only works through a mock, label that limitation prominently; do not call the live feature done. No hidden relaxation of safety, access, retention or report correctness to pass a demo. A production-ready claim additionally requires approved provider integration and environment-specific verification.

The handoff includes a launch-readiness proposal, not a deployment. Public release, private hosted sharing, spending, real customer onboarding, outreach and payments all remain separately gated. No calendar completion promise is made before the baseline/capability checks establish the remaining work.
