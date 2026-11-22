# Delivery evidence implementation

Updated 2026-09-23. Local implementation under DEC-012. Synthetic checks are not customer results, external approvals, payment, or a production-readiness declaration.

## Scope now implemented

- Manually recorded AI observations, source references, optional raw response, citations, collection conditions, and separate nullable mentioned/recommended/cited assessments.
- Up to three logical page improvements per pilot, with immutable proposal revisions. A new revision starts unapproved even when an older revision was published.
- External customer approval evidence and publication evidence tied to the exact proposal revision. Recording publication does not publish a page.
- Sourced AI-referral visit and qualified-lead counts, including explicit unknown values and reasons. No summing of overlapping periods or causal inference is performed.
- Append-only corrections with reason, predecessor, single-successor enforcement, and retained history. Closed pilots allow corrections to existing evidence only.
- Private workspace forms, history, paginated evidence lists, revision-specific review, and approval/publication correction controls. No private records are stored in browser storage.

## Schema and transaction boundaries

`drizzle/0002_cold_the_leader.sql` was generated from `db/schema.ts` and reviewed in full. It adds observations, citations, improvements, improvement revisions, change approvals, change publications, and outcomes. This brings the application schema to **19 of the 23 approved logical tables**, plus three preserved legacy exploratory tables. Report snapshots, report shares, report sessions, and deletion records remain outstanding.

All three migrations have been exercised in order against new disposable Miniflare D1 databases. No existing or remote database was migrated. Prior migration files were not rewritten.

Composite foreign keys enforce same-pilot/question/revision relationships. Outcome corrections retain the same metric, period, source and pilot. Improvement slots are unique and bounded to 1–3. Raw responses are bounded to 64 KiB in UTF-8, both in validation and a database byte-length check. Failed/unavailable runs require NULL assessments and a reason.

Writes are atomic batches fenced by pilot version, lifecycle status and fresh operator authorization. Improvement PATCH also requires the improvement ETag. Creates use endpoint/pilot/operator-scoped idempotency reservations; lease validity is checked using a fresh timestamp after evidence preparation. The guard failure rolls back the evidence, parent version change and receipt. Readiness flags remain unset.

## Endpoint contract refinements

Paths below are relative to `/api/v1/operator/pilots/{pilotId}`. All require active allowlist authorization. Mutations require same-origin CSRF protection; creates also require an `Idempotency-Key`.

| Endpoint | Behavior |
| --- | --- |
| `GET/POST /observations` | Record or list manual observations; filters `questionId`, `platform`, inclusive `from`, exclusive `to`, `history` |
| `GET/POST /outcomes` | Record or list sourced measurements; filters `metric`, `history` |
| `GET/POST /improvements` | Record a new logical improvement or list the three current proposals |
| `PATCH /improvements/{changeId}` | Discriminated `revise`, `approve`, or `publish` action with `If-Match: "vN"` |
| `GET /improvements?view=revisions&changeId=…` | Immutable proposal revision history |
| `GET /improvements?view=approvals&revisionId=…` | Approval history, including correction links |
| `GET /improvements?view=publications&revisionId=…` | Publication history, including correction links |

Paginated history accepts `limit` 1–50 and an opaque cursor bound to its pilot, view and filters. Default observation/outcome lists exclude superseded rows; `history=true` includes them. Improvement overview is always bounded to three slots and is not cursor-paginated. Record URLs are inert HTTPS references without embedded credentials; they are never fetched by these operations.

Current revision state is derived rather than copied forward. A publication counts as current only when it points to an unsuperseded approval for the same revision and follows its timestamp. Correcting that approval preserves the historical publication record but removes its current published status until a matching publication correction is recorded. The workspace explicitly explains this behavior.

## Verification

`tests/evidence.test.mjs` runs through the real versioned handler against isolated Miniflare D1, not an in-memory SQL imitation. The full suite currently reports **37 tests passed, zero failures** using bundled Node v24.19.0.

Coverage includes every new route's anonymous/unlisted denial, CSRF/origin checks, inactive pilots, required request keys, same-body replay/different-body conflict, distinct true/false/NULL assessments, failed-run validation, UTF-8/body bounds, unsafe links, unknown fields, future timestamps, agreed-question membership, competing corrections, immutable originals, Unicode/scoped cursor handling, zero-versus-unknown outcomes, matching correction series, three-slot limit, exact-revision approval, publication chronology, stale ETags, revision reapproval, same-pilot foreign keys, expired-lease rollback, revocation after preflight, and closed-pilot correction-only behavior.

Type checking and the production build pass. Sites/Next/React guidance keeps bindings and authorization server-side, reuses installed select/tabs/checkbox primitives, loads independent records in parallel, and aborts obsolete reads. The UI reports validation details, preserves fields on failed saves, retains retry keys for uncertain creates, and does not use persistent browser storage for customer data. After a reload, an uncertain save must be reconciled against history before creating another record.

### Reproducible synthetic browser workspace

Run from the application directory with the bundled Node runtime:

```sh
node --experimental-strip-types tests/browser-fixture.mjs
```

This explicit test entry binds only `127.0.0.1:4179`, rejects unexpected Host headers and production mode, applies migrations to a new temporary directory, injects a synthetic identity into the service boundary, and renders the actual workspace components. It is not imported by an application route or the Worker build. Stop it with SIGINT/SIGTERM to dispose its runtime and remove only its own temporary database. No live login bypass or readiness flag is added.

The fixture's shutdown ownership was corrected after a library signal handler exited before cleanup. The first fixture's identified test-only directory was removed explicitly; a restarted fixture then exited cleanly on SIGTERM and left no synthetic browser-test directories. All test browsers and fixture servers were closed. No existing database was removed.

Browser checks verified meaningful content, pilot navigation, recording synthetic approval then publication, and a new revision returning to proposed while its predecessor remains published. A mobile outcome correction changed an explicitly unknown value to a sourced synthetic zero; the saved UI displayed `0`, not `Unknown`. Desktop and 390px mobile captures were inspected; sampled views had no framework error overlay or horizontal overflow. Native date-time input values required direct DOM population during automation, so manual date-picker usability is not certified by this run. The final regression suite again passed all 37 tests; final type/build checks passed. All 18 Markdown documents were checked for local links, with no broken links found.

## Remaining work

Subsequent progress: [immutable report snapshots and the public walkthrough](report-snapshots.md) are implemented locally. The list below remains the broader milestone scope; sharing/session, retention and hosted-readiness work are still incomplete.

- Immutable report projection/calculations, snapshots, share/revoke and AMEND-001 sessions.
- Retention/deletion and independent recovery/restore testing.
- Complete machine-readable OpenAPI and requirement-to-test traceability.
- Complete older inquiry-note and question-history UI access; broad keyboard/accessibility, refresh, failure and cross-browser journeys.
- Hosted identity/ingress, primary-read/revocation, safe live audit fetch and operational verification before enabling real customer use.
- Contracting identity, reply address, payment arrangements and launch authority before actual sales/onboarding.

The fixture demonstrates delivery workflow behavior. The public technical demo still proves only its computed check improvement, not increased AI visibility, traffic, leads or revenue. No customer was contacted and no external website was changed.
