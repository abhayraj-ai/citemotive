# Implementation evidence and capability register

Updated 2026-09-24. Local synthetic evidence only; not production certification.

## Latest connected-demo evidence

The [browser delivery follow-up](browser-delivery-evidence.md) verifies selected saved evidence through the fictional customer report: an unknown-assessment observation, a revision-specific approval/publication record, unknown traffic, private-reference exclusion, token-free mobile refresh and revoked access. DOM form submission was needed for reliable automation; ordinary pointer/date-picker behavior is not certified. No implementation changed or new regression run was claimed in that follow-up.

The [connected browser demo](connected-browser-demo.md) now carries an audit-demo inquiry into the same isolated operator workspace, activates a fictional pilot with 25 agreed questions, saves an initial report from its attached findings, and exercises token-free refresh and revocation. Full regression: **198 tests pass**; final type check and build pass. The [six-week service rehearsal](pilot-journey.md) separately covers 175 synthetic observations and weekly/final delivery. Neither proves real reach gains, a full six-week browser rehearsal, or hosted readiness. Historical test totals below are milestone snapshots, not the current aggregate.

## Baseline

Existing app: `answertrail/`, React/TypeScript on the existing Sites/Vinext starter with a declared D1 binding. Preserve its lockfile and legacy tables. The workspace root is not a Git repository; Sites source opening initialized `answertrail/.git`. There are no commits or hosted versions. All plans now live in that checkout's `docs/` folder; the workspace-root `docs/README.md` is only a navigation pointer.

Initial type checking failed on an untyped JSON response in the exploratory audit form; that error was corrected. Existing audit code used DNS preflight followed by a separate fetch, which does not establish connection-safe SSRF protection. Existing inquiry code did not implement approved retry semantics. Neither is considered a production-ready endpoint.

## Technical demo verified

- `/demo` compares two source fixtures for fictional `flowledger.example`.
- The actual analyzer computes 1/11 passing checks before and 11/11 after. This is a technical-check count, not an AI visibility score.
- Both variants expose the findings, evidence, source text, and downloadable JSON. No website or AI service is contacted.
- Browser verification: after-tab selection, rerun control, live status update, 11 passing findings, no detected framework error overlay, no desktop horizontal overflow.
- Desktop 1280px and mobile 390px screenshots inspected. The mobile screenshot covers the working results/controls, not every page section.
- `node --experimental-strip-types --test tests/demo.test.mjs`: 4 tests passed.
- `npx tsc --noEmit`: passed after the response typing fix.
- Local `/demo` returned HTTP 200. The in-app preview-open request was queued; separate browser rendering was verified.

These results prove that the fixture transformation satisfies this checker. They do not prove indexing, AI recommendations, visits, leads, revenue, customer adoption, or causation. The website states these limitations.

## Capability register

| Capability | Status | Remaining evidence |
| --- | --- | --- |
| Technical fixture analyzer and demo | Verified locally | Broader parser edge-case review before live scans |
| Saved public audit and inquiry handoff | Collected creation/read/association service-tested; website fixed-fixture save/reopen/inquiry journey browser-verified | Hosted activation and broader acceptance remain; see [website journey](website-audit-journey.md) |
| Audit creation orchestration | Signed-service checkpoint recovery and atomic save verified; fixed-fixture website demo supports exact retry after reload | Arbitrary customer scans and hosted acceptance remain disabled; see [website journey](website-audit-journey.md) |
| Guarded D1 writes | Verified locally on isolated Miniflare D1 | Hosted adapter and additional operator invariants still unverified |
| Inquiry persistence/retry | First slice verified locally | Live ingress, operator handling and retention/recovery remain required before customer intake |
| Connection-safe website fetch | Controlled transport/collector/worker, signed HTTP client/service, durable recovery and saved-audit integration verified locally; live scans remain disabled | Fixed-fixture browser demo is separate; network-backed customer browser activation and hosted acceptance remain incomplete. See [collected creation](collected-audit-creation.md). |
| Operator ingress and allowlist | Allowlist/guarded writes verified locally; hosted ingress unverified | Trusted hosted identity, direct-origin bypass tests and complete authenticated browser flow |
| Report shares and sessions | Implemented and verified locally | Hosted trust/cookies, adversarial browser acceptance, cleanup/restore remain; see confidential-report-access.md |
| Immutable report snapshots | Implemented and tested locally, including private runtime source availability, historical/audit selectors and uncertain-save reconciliation | Broader browser/accessibility and hosted acceptance remain; see report-builder-reconciliation.md |
| Machine-readable API contract | 29 operations documented; exercised runtime request/response and inventory checks pass; prior contract-only structural validation recorded | Server refinements, live audit creation and hosted behavior are not certified; see api-contract.md |
| Retention/recovery | Read-time expiry, bounded cleanup, scoped pilot/inquiry erasure and restartable local recovery coordinator verified with separate-ledger logical restore | Production coordination/provider controls and additional scopes remain; see recovery-coordinator.md |
| Hosted environment | Private project registered, zero versions | Complete product build, migration review, private publication and runtime verification |
| Customer operations | Not ready | Contracting identity, reply address, payment arrangement, privacy review, fulfilled test engagement |

## Original next slice (historical)

Implement public inquiry contracts and guarded persistence with generated additive migrations, tested on a disposable synthetic database. Prefix new physical tables with `cm_` to preserve the legacy exploratory tables; logical entity meanings remain those in the approved DB design. Do not migrate or erase unknown customer data. Complete the supporting method/offer/intake pages while keeping unavailable live capabilities explicit.

## Inquiry slice evidence

Generated `drizzle/0000_modern_otto_octavius.sql` from the schema and inspected its complete SQL. It contains the three legacy table definitions plus seven new application tables: operators, public audits, consent versions, inquiries, idempotency records, rate buckets, and activity events. This is **not** the complete approved 23-table model. Remaining entities, cross-table lifecycle rules, OpenAPI, and operator flows are still to be implemented. No migration was applied to an existing or remote database.

The migration ran against a fresh disposable Miniflare D1 database only. Tests verified lost-response replay, concurrent duplicates, different-body conflicts, lease takeover fencing, final-assertion rollback, NULL/string/boolean guard rejection, quota enforcement on retries, receipt-only output, missing audit/retired consent, 24-hour retry expiry, persistence across runtime restart, and foreign-key integrity. Test-owned databases were removed afterward; no existing database was deleted.

The system Node v24.2.0 crashed/mishandled nested tests with the installed Miniflare runtime. The bundled Node v24.19.0 completed the same suite: **15 tests passed, zero failures**. The installed Worker runtime supports dates through 2026-05-22; tests use compatibility date 2026-05-01. These are local compatibility findings, not hosted guarantees.

Command from the app directory: `/Users/viprasingh/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node --experimental-strip-types --test tests/*.test.mjs`. Local socket access was required by Miniflare. `npx tsc --noEmit` also passed before the final UI edits; the final UI type/build/browser checks are recorded separately when complete.

The versioned intake adapter remains disabled by default. No readiness flags/secrets or consent row were provisioned for live intake. The legacy inquiry endpoint is retired (410), and the legacy/versioned live audit endpoints return unavailable (503) without invoking the unsafe exploratory fetcher. A configuration flag is not proof of a trusted ingress: verify the deployment boundary before ever enabling it.

Supporting pages now describe the exact approved pilot scope and demo limitations. Production privacy/contact details remain unresolved. UI success/error flow is implemented but only the disabled pre-launch state is currently available in the website; do not claim browser-level live submission was verified.

## Final checks for this slice

- `npx tsc --noEmit`: passed after all UI changes.
- `npm run build`: passed; all 13 page/API routes were emitted. Vinext reported its normal static-analysis limitation for classifying page dynamism; this is not a claim that those pages are statically rendered.
- HTTP checks: home, demo, methodology, privacy, inquiry, both demo downloads returned 200; `/pilot` redirected to inquiry and `/report/example` to demo; unknown demo variant returned 404.
- Safety checks: legacy inquiry returned 410, versioned inquiry returned 503 `INTAKE_UNAVAILABLE`, and both live audit routes returned 503. No real scan or customer save was performed.
- Browser checks: homepage navigation to the demo worked; meaningful content and no detected framework overlay/desktop overflow. Inquiry showed disabled, labelled controls and explicit pre-launch notice. Updated demo rendered at 1280px and 390px; screenshots inspected. The after tab and rerun control returned 11 passes with a live status announcement and no mobile overflow/overlay.
- Documentation: 16 Markdown documents inside the app repository; relative link validation found zero broken links. The root navigation pointer is not a duplicate source of plans.
- React/Next review: server-only bindings remain in server pages/handlers; client receives only a readiness boolean. Consent uses the installed checkbox, form fields use installed primitives, status/errors are announced, and no contact data is persisted in browser storage. This is not an accessibility certification.
- No commit, push, hosted publication, operator allowlist provisioning, paid service activation, outreach, customer onboarding or production migration occurred.

Milestone status: M0 partially verified; M1/M2 inquiry slice implemented locally. The [operator workflow slice](operator-workflow.md) adds inquiry-to-active-pilot delivery, and [delivery evidence](delivery-evidence.md) adds observations, improvements, approvals/publications and outcomes. [Report snapshots](report-snapshots.md) adds immutable report calculation/review and a public fictional walkthrough. [Confidential access](confidential-report-access.md) adds reviewed seven-day links, revocation and scoped refreshable sessions. Migration source defines all 23 application tables. [Scoped erasure/recovery](scoped-erasure-recovery.md) implements bounded local pilot/inquiry deletion; the [local coordinator](recovery-coordinator.md) adds restartable sequencing, historical-child reconciliation, changing-ledger detection and expiry integration. Production coordination and additional scopes remain. [Report-builder reconciliation](report-builder-reconciliation.md) adds historical/audit selection, preserved draft selections and an exact-save retry tested after a synthetic lost acknowledgment. [API-contract verification](api-contract.md) adds OpenAPI and exercised request/response checks. [Saved public audits](saved-public-audits.md) adds public retrieval and a browser-verified inquiry handoff while live creation remains disabled. [Local audit creation](audit-creation-rehearsal.md) verifies synthetic scanner orchestration, atomic save/retry and deadline handling without a production POST adapter. The audit-creation milestone passed 104 tests, type checking and build. The subsequent [transport foundation](audit-transport-foundation.md), locally approved under DEC-013, adds six destination-policy/pinned-option tests; that milestone passed 110 tests. Subsequent [bounded transport](bounded-audit-transport.md) adds controlled DNS/TLS, redirect, body-budget and cancellation tests; that transport milestone passed 120 tests. The [collected example](collected-audit-demo.md) adds a three-resource collector, bounded worker analysis, provenance and a calculated 1/11 → 11/11 before/after result. That collector milestone passed 133 tests. The [local execution protocol](../architecture/audit-execution-protocol.md) adds signed requests, expiry, durable local replay/workload admission and result validation; that milestone passed 148 tests. The [local HTTP adapter and portable client](audit-http-client.md) add actual localhost ingress, bounded responses, cancellation, Worker-runtime interoperability and controlled collector integration; that milestone passed 167 tests. The [execution-recovery coordinator](../architecture/audit-execution-recovery.md) adds durable private checkpoints, fenced takeover, restart recovery and refusal of automatic rescans after uncertain dispatch; that milestone passed 179 tests. The [collected-creation integration](collected-audit-creation.md) connects checkpoint recovery to atomic saved reports, preserves resource metadata, and verifies actual controlled collection through saved reads, replay and inquiry association; that milestone passed 189 tests. The [website journey](website-audit-journey.md) adds a fixed-fixture local create/save/reopen/inquiry demonstration, browser-verified exact retry after reload, and desktop/mobile checks; the latest full suite passes 195 tests, and type checking and build pass. Hosted customer activation and broader acceptance remain outstanding. M3/M4 still require broader browser/accessibility and hosted acceptance; M5–M6 remain incomplete. Next: remaining erasure scopes, provider recovery verification, safe live-audit transport and operational/business launch inputs. Do not call the end-to-end product or company complete from these milestones.
