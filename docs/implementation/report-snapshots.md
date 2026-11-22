# Immutable report snapshots and public walkthrough

Updated 2026-09-23. Implemented under DEC-012 using local synthetic data only. This is progress toward M4, not completion of confidential sharing, production readiness, or the company.

Subsequent progress: [confidential report access](confidential-report-access.md) now implements reviewed links, revocation and refreshable sessions with local verification. References below to absent sharing/session services describe this snapshot slice's original boundary, not the latest implementation state.

[Current source availability](report-source-availability.md) now adds a separate private status panel and runtime availability checks. Frozen snapshots and manifests remain unchanged after source expiry or purge. [Scoped erasure/recovery](scoped-erasure-recovery.md) records the subsequent synthetic retention/recovery work.

[Report builder and reconciliation](report-builder-reconciliation.md) subsequently adds historical/audit selectors and exact-request retry recovery. The implementation and remaining-scope sections below record the original snapshot slice, not a current backlog.

## Implemented behavior

- `POST /api/v1/operator/pilots/{id}/reports` builds a frozen weekly/final report from explicitly selected saved evidence, with an idempotent receipt.
- `GET /api/v1/operator/pilots/{id}/reports` lists bounded snapshot metadata and share counts, using pilot-scoped cursors.
- `GET /api/v1/operator/pilots/{id}/reports/{reportId}` returns the exact customer projection and a separately identified private manifest to an authorized operator.
- The operator workspace selects baseline/follow-up runs, current page-change revisions and sourced outcomes, saves a snapshot, and renders its exact customer view. The manifest is in a separate private panel.
- A new corrected report has its own ID, references the same-pilot predecessor, and does not rewrite the original. Only the current correction head can receive a successor.
- Reports must normally be saved while the pilot is active. Closed pilots accept corrections to existing reports, not new ordinary reports.
- `/demo/report` is a public, explicitly fictional calculation walkthrough using the same projection function and renderer. `/demo` links to it; the legacy `/report/example` redirects there. It is not a customer case study.

## Physical schema

Generated and fully inspected `drizzle/0003_lively_lockjaw.sql`. It adds report snapshots, report shares, report sessions and deletion records, completing migration-source definitions for all **23 approved logical application tables**, plus the three untouched legacy exploratory tables.

Schema presence does not mean every feature is implemented. Share/session issuance, customer report access, revocation and deletion/recovery workflows are still absent. Their tables provide the approved relationships for the next service slice; no real access tokens or sessions were issued.

Composite relationships bind snapshots to pilots, share review to the exact report digest, sessions to a matching report/share/pilot, and corrections to a same-pilot report. The migration is additive; earlier migrations were not rewritten. All four migrations have run only against isolated synthetic test databases. No existing or remote database was migrated.

## Calculation and privacy contract

The report request includes kind, reporting period, customer-facing summary/limitations, baseline and follow-up observation IDs, selected improvement-revision IDs, outcome IDs with customer-safe source labels, optional attached-audit finding selections, and optional `correctsReportId`.

Selections are bounded to 250 runs per sample, 12 improvement revisions, 50 outcomes and three audit selections. IDs must not repeat within or between observation samples. Observation timestamps and complete outcome periods must fit within the reporting period. Outcome sources/periods are never automatically summed. The combined frozen projection and private manifest are bounded to 1 MiB. Source reads use chunks of 40 IDs to keep prepared-statement parameters bounded.

The server selects only current, same-pilot observations/outcomes. Improvement state is calculated for the exact selected revision; historical revisions may remain published while the current proposal is unapproved. Page-change states are captured at snapshot creation and their evidence timestamps remain explicit. Technical findings may come only from the unexpired audit attached to the pilot's inquiry and matching its website origin.

Rates are grouped by question-set revision, platform, model, collection method, search mode, language and market. For each metric:

- Numerator: successful selected runs assessed true.
- Denominator: successful selected runs with a non-NULL assessment for that metric.
- Successful unknown assessments and failed/unavailable runs are counted and disclosed separately.
- No eligible denominator means NULL/Unknown, not zero percent.

Comparisons require the same disclosed collection group, a known model, identical question/exact-prompt/repeat-count samples, and ordered, non-overlapping baseline/follow-up times. Otherwise the report marks the samples not comparable and does not calculate a percentage-point change. Matched observed conditions still do not establish causation, representative coverage or independent buyer reach. No pooled average across incompatible groups is produced.

The customer projection is constructed field by field. It excludes inquiry contacts/consent, internal research notes, raw model responses, private source references, operator identities, customer-approver identities, approval/publication proof, and source record IDs. Customer-safe outcome labels are explicitly entered, not copied from private references. User-authored summary, proposal and measurement-description text still require human review: this is an allowlisted projection, not an automatic PII detector.

The private manifest freezes selection IDs, source digests, generation version, calculation version and reporting period. It does not retain raw source text or extend source retention. Dynamic source-availability annotations after purging remain part of the retention work; the current manifest explicitly says source existence must be checked rather than promising continued retrievability.

## Consistency and access

Every report operation uses the existing active-operator authorization, quotas and CSRF boundary. Creation uses the same pilot/operator-scoped retry lease and atomic guard pattern as evidence writes. All normal evidence writers advance the pilot version; a change during generation causes snapshot creation to roll back instead of committing mixed source generations. Retention/purge tooling must also advance that version when it changes report source state.

Authorized erasure records for the report, pilot or inquiry deny report reads/listing before physical cleanup. Report access also ends at the pilot's twelve-calendar-month closure boundary, with leap-day clamping. Snapshot creation rechecks pilot erasure, correction-head availability and selected audit availability in its write batch. These checks do not implement the remaining erasure or recovery workflow.

## Verification

The final automated run reports **51 tests passed, zero failures** with bundled Node v24.19.0. New tests cover independent metric denominators, failed/unknown exclusions, mismatched comparison conditions, private-field exclusion, explicit unknown outcomes, duplicate selections, calendar retention, fictional-demo labeling, every report route's authorization, CSRF, same-body replay, changed-body conflicts, immutable snapshots after source corrections, missing/superseded/out-of-period evidence, correction heads, scoped cursors, generation races, attached/expired audit selection, allowlisted audit fields, erasure denial, and foreign-key integrity.

Type checking and the production build pass. The build includes `/demo/report` and the existing operator route; no production migration or deployment was performed.

Browser verification used the actual report components and real service handler against the disposable synthetic D1 harness:

1. Selected a synthetic baseline run, proposal revision and unknown outcome.
2. Entered a customer-safe source label and explicitly synthetic summary/limitations.
3. Saved a report and received an immutable-report receipt.
4. Opened the exact customer view with the correct denominator, unknown citation rate, absent follow-up sample, proposed change, and unknown referral visits.
5. Verified the raw response did not appear in the customer-view DOM.

The public walkthrough was checked on desktop and at 390px and 320px. A narrow-screen grid/table sizing defect was found and fixed; tables use focusable horizontal scroll regions so labels need not break mid-word. Screenshots were inspected and sampled pages had no framework error overlay. Date-time controls were populated directly during automation, so manual native-picker usability is not certified. Broad accessibility/cross-browser testing remains outstanding.

Sites/Next/React guidance kept database access server-side, reused installed table/select/checkbox controls, used explicit serialized customer projections, and loaded independent evidence lists in parallel. No private browser storage or third-party report scripts were added.

## Remaining scope

- Seven-day link issuance/review, metadata and revocation; only token hashes may persist.
- AMEND-001 session exchange/read/close, report-scoped secure cookies, rate limits, customer shell, refresh, CSRF and revocation checks.
- Production-origin ingress/identity and authoritative-read verification; readiness flags stay unset.
- Full report selectors for historical improvement revisions and attached-audit findings (already supported by the snapshot API), and robust draft selection reconciliation when evidence changes.
- Dynamic private source-availability annotations, retention/erasure workers, independent recovery ledger and restore drill.
- OpenAPI, full end-to-end failure/refresh/accessibility verification, operational/business launch inputs.

No customer result, genuine approval, payment, or reach lift has been demonstrated. The public example proves calculation/rendering behavior with disclosed invented inputs. The earlier technical demo separately proves its fixture check-count improvement. Neither proves increased recommendations, visits, leads or revenue.
