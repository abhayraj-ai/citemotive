# Low-level design

Version: 0.1. Prepared: 2026-09-23.

Effective design: **v0.2 = approved base v0.1 plus [AMEND-001 v0.1](report-access-amendment.md)** (DEC-011). The amendment adds the report-session service and access flow. The historical refresh reservation in DEC-009 was resolved by DEC-011; the rest of this base direction is unchanged.

Status: **Design direction approved on 2026-09-23 (DEC-009).** The founder replied “Approved” to the LLD review, explicitly reserving report-refresh behavior for UX review. Refines the approved [HLD](hld.md), [API](api-design.md), and [database design](database-design.md). This approval changes no application code, schema, provider configuration, or live data. See the [decision log](../decision-log.md).

## Approved direction and boundary

The module boundaries, processing flows, guarded-write strategy, security controls, and failure/recovery direction below are approved. Approval is of the design, not an instruction to implement or launch. UX, provider capabilities/costs, and the implementation/verification plan remain separate gates.

The cross-document report-refresh issue was subsequently resolved by AMEND-001 (DEC-011): a separate report-scoped HttpOnly session supports refresh while the original bearer token stays out of persistent browser storage. PRD AC-03 is not waived. Design approval does not establish that this behavior is implemented or verified.

## Existing scaffold: evidence, not an approved implementation

Read-only inspection found:

- [package.json](../../package.json) and [vite.config.ts](../../vite.config.ts) use React/TypeScript, Vinext, and a Cloudflare-compatible runtime. A Next dependency does not establish that every Next runtime feature works identically here.
- [safe-fetch.ts](../../lib/safe-fetch.ts) resolves a hostname through a separate DNS request and subsequently fetches its URL. That preflight does not demonstrate that the connection used the checked address. Its timeout/byte constants also differ from the approved API. It is no longer reachable from the audit endpoints; do not certify it as production-safe or reuse it unchanged.
- [chatgpt-auth.ts](../../app/chatgpt-auth.ts) reads identity headers. Their trust depends on the actual ingress stripping forged client headers and preventing ingress bypass. The helper itself does not establish either property or apply the operator allowlist.
- Local configuration includes a mock-auth mode. Production must reject development identity injection and mock fixtures. No provider integration is approved merely because it is present in the scaffold.

Next.js skill guidance informed the route separation and server/client boundaries below. Its general preference for Server Actions does not replace the founder-approved `/api/v1` JSON contract. The existing Worker-compatible direction also takes precedence over a generic Node runtime default. Runtime-specific behavior must be verified against the actual deployment adapter.

## Modules and dependency direction

Proposed module locations under the existing application directory; these files are not being created now:

```text
app/api/v1/**/route.ts        thin HTTP adapters for approved endpoints
components/**                public forms, operator views, report rendering
lib/contracts/**             input/output schemas, enums, API DTOs
lib/server/http/**           bounded parsing, request IDs, errors, CSRF
lib/server/auth/**           verified identity adapter and allowlist checks
lib/server/audit/**          scan coordinator, safe transport, pure checks
lib/server/pilots/**         inquiry, agreement, questions, evidence, changes
lib/server/reports/**        projection, calculation, snapshot, sharing
lib/server/persistence/**    repositories, guarded batches, retry records
lib/server/operations/**     quotas, retention, recovery, safe diagnostics
lib/server/platform/**       runtime bindings and capability checks
tests/**                     unit, contract, database, integration, browser
```

Routes call services; services call repositories and platform adapters. Business rules must not live only in components, and repositories do not import UI code. Only the audit transport can fetch user-supplied destinations. Report generation, source-reference recording, and inquiry validation do not make arbitrary outbound requests.

Public pages and API handlers occupy different route paths. Client components receive explicit serializable DTOs, never raw database rows, bindings, secrets, or identity-provider objects. UI mutations use the approved API instead of introducing an alternate unreviewed write path. Shared contract types contain no server dependencies. Build verification must detect server-module imports in browser bundles.

## Internal interfaces

| Interface | Inputs / result | Invariant |
| --- | --- | --- |
| `IdentityVerifier.verify` | Request → verified issuer/subject/session expiry or unauthenticated | No trust in caller-supplied identity headers without a verified ingress boundary |
| `OperatorPolicy.require` | Verified identity → active operator context | Read current authoritative allowlist; reject by default |
| `RequestParser.parseBounded` | Body stream, schema, byte cap → validated DTO | Enforce cap while reading, before JSON parsing; reject unsupported content encoding |
| `QuotaService.consume` | Rule, derived subject, time → accepted or retry-after | Atomic allowance check/increment across instances |
| `IdempotencyService.reserve` | Scope, key digest, fingerprint → replay / lease / conflict | One unexpired lease generation may commit |
| `SafeHttpTransport.fetchPublic` | Canonical target, deadline, resource/total budget → bounded response or typed failure | Validate the actual connection destination; no automatic redirects |
| `AuditChecks.evaluate` | Bounded parsed resource facts → findings | Pure deterministic checks; never execute website content |
| `GuardedUnitOfWork.commit` | Server-built prepared statements and guard assertions → saved result | All business rows, history, and replay receipt commit or none do |
| `ReportService.snapshot` | Pilot, evidence IDs, period, narrative → immutable projection | Same-pilot, consistent evidence; no private fields in shared DTO |
| `ShareService.read` | Report ID, capability, time → reviewed projection or generic unavailable | Hash, expiry and revocation checked before every read |
| `RetentionService.plan/apply` | Clock, policy, cursor, authorized scope → bounded cleanup progress | No deletion before approved scope; recovery record first |

These are design interfaces, not declarations that the corresponding providers or code are operational. Inject clock, random source, identity verifier, network transport, and database adapter for deterministic tests; production rejects test implementations.

## HTTP processing pipeline

1. Generate a server request ID; identify the allowed method/route. Set no-store headers. Never use raw URL queries, Authorization headers, or request bodies as log labels.
2. For operator routes, verify identity and current allowlist membership before exposing data. For cookie-authenticated mutations, validate exact origin and a session-bound CSRF token. Reject unapproved cross-origin access; origin checking is not a replacement for authorization or CSRF protection.
3. Validate content type, stream size, JSON shape, allowed fields, identifiers, timestamps, and enum values. Apply the API's 16 KiB public / 128 KiB operator caps and 64 KiB response-text cap. No silent truncation of submitted evidence.
4. Apply shared abuse limits using trusted ingress network metadata. If identity metadata or the quota store is unavailable, fail closed for public writes instead of trusting `X-Forwarded-For` from the caller.
5. For required POST routes, validate a high-entropy idempotency key and derive a keyed fingerprint from the canonical validated request. For PUT/PATCH, require the applicable ETag precondition. Share issuance uses neither automatic retries nor plaintext-token replay.
6. Invoke the service, enforce workflow rules again at the write boundary, commit durably, and serialize only the approved response projection. Return success only after persistence acknowledgment.
7. Map typed errors to API status/codes. Unknown internal failures produce a safe message and request ID, not provider diagnostics. Preserve client form inputs in memory; no PII autosave in browser storage by default.

Structured logs contain action code, duration, safe status category, request ID, and non-sensitive counts. Operational logs follow the approved 30-day target only after the selected provider's configuration is verified. Never claim a logging retention policy is active merely because it appears here.

## Website audit algorithm

### Destination and transport controls

Canonicalize the submitted public HTTPS origin with a standards-based URL parser. Reject userinfo, non-default ports, non-origin paths, queries, fragments, malformed/obfuscated host forms, and non-public address literals. Internal resource URLs may have paths; the submission-origin rule must not accidentally reject `/robots.txt` or a sitemap path.

Before every connection and redirect hop, require a transport that prevents connections to loopback, private, link-local, metadata, reserved, multicast, or other non-public destinations across IPv4 and IPv6, including mapped/encoded forms. Resolve/validate all relevant address answers and bind the connection to an allowed result while retaining correct hostname/TLS verification, or use a provider facility demonstrably enforcing equivalent egress controls. A separate DNS preflight followed by a fresh hostname fetch is insufficient against address changes between those operations.

This is a **provider capability gate**, not a claim that Worker `fetch` exposes address pinning. If the selected runtime cannot prove safe destination enforcement, keep public audits disabled with `503 AUDIT_UNAVAILABLE` and return for approval of a suitable runtime or controlled egress service. Do not quietly add a proxy, purchase a service, or weaken checks. OWASP recommends validating resolved addresses and controlling redirects for SSRF defenses. [OWASP SSRF prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html).

Use a fixed descriptive user agent, no customer cookies/credentials, and no browser execution. Redirects are manual, HTTPS-only, at most three hops per logical resource; each target gets the complete safety check. Cross-origin redirects are allowed only through those checks and are recorded as public evidence, not treated as proof of ownership. Discard redirect bodies and never forward authorization/cookies.

### Bounded collection and checks

1. Reserve the idempotency lease and audit allowance. Start one 20-second monotonic scan deadline covering resolution, redirects, reads, and parsing.
2. Fetch the homepage. Each request has at most five seconds, capped by remaining scan time; each logical resource has at most 1 MiB decoded bytes and the scan at most 3 MiB. Abort/cancel streams at the first limit. Do not trust Content-Length alone. Compression handling must bound decoded data and CPU; disable unsupported decoding paths rather than buffer unbounded content.
3. If the homepage resolves safely, inspect its final public origin's robots file, then at most one safely discovered sitemap. Prefer the first valid robots-declared HTTPS sitemap; if none is declared, one conventional `/sitemap.xml` attempt is permitted. Do not follow sitemap indexes or fetch listed pages. All sitemap targets use the same transport controls.
4. Parse static HTML/XML/text with runtime-compatible parsers that execute no scripts, load no external entities/resources, and have bounded input/depth. Parser/library selection and version validation are implementation-plan items. JavaScript-only content and unexamined resources remain unknown, not failed recommendations.
5. Run versioned deterministic checks; store only allowed public facts and bounded explanations/actions. A 404 robots/sitemap result is an observed HTTP result, not an automatic indexing or visibility failure. A timeout, denial, malformed resource, or unfinished check has an explicit limitation.
6. If meaningful observations exist, produce complete/partial findings and save them with check version, timestamp, 90-day expiry, activity event, and the completed retry receipt atomically. Otherwise return the approved unavailable/timeout response without a fabricated success report. Database work after scanning needs its own short bounded budget validated against the host's request limit; the scan deadline is not a promise about total network round-trip time.

| Check group | Evidence examined | Claims explicitly excluded |
| --- | --- | --- |
| Fetch/access | Status, redirect result, observed directives for identified crawlers | Guaranteed future crawler access |
| Indexing signals | Robots/meta/header directives, canonical and sitemap signals | Actual indexing or AI recommendation |
| Readable information | Static title, headings and presence of product/pricing/about/contact links | Fetching those links or judging unrendered application content |
| Structured content | Presence and parseability of supported structured data | Eligibility guarantees or invented mandatory AI schema |

Precise crawler user-agent mappings, robots parsing semantics, check explanations, and unsupported cases become a reviewed check catalog in the implementation/verification plan. Do not ship a vague “AI readiness score.” No model call, paid search call, or automated observation collection is part of this scan.

## Database writes, retry leases, and concurrency

Use parameterized prepared statements and the provider's verified atomic batch mechanism. D1 documents rollback of an entire batch when a statement fails; SQLite's `changes()` reports rows changed by the last completed modifying statement, excluding trigger side effects. Neither fact makes a zero-row conditional update fail automatically. [D1 batch semantics](https://developers.cloudflare.com/d1/worker-api/d1-database/), [SQLite changes()](https://www.sqlite.org/lang_corefunc.html#changes).

### Proposed guarded batch pattern

- Each mutation is a server-built template, not a sequence supplied by the client. Generate related IDs before entering the batch; no network I/O occurs inside it.
- Start with a guarded root mutation: match resource/version/pilot, current workflow state, active operator, and any required live retry-lease generation. For a create, use an insert guarded by the same prerequisites.
- Immediately follow each required conditional mutation with an assertion event insert into `activity_events`. Its server-generated `metadata_json.guardPassed` is computed in SQL from `changes() = expectedCount`, not from a JavaScript guess. Add a physical CHECK constraint requiring this field to be an integer 1 for these mutation-assertion actions; missing/NULL/0 must fail. A zero-row guarded update thus causes a constraint failure and rolls back the batch.
- Insert dependent records and history. Enforce ordinary uniqueness and same-pilot foreign keys. For aggregate rules such as exactly 25 agreed questions, insert a final assertion event whose guard value is computed from the actual stored rows inside the same batch. Failed assertions also roll everything back.
- Finalize the retry receipt with a matching lease generation and assert one row changed. Public audit/inquiry events may have no operator, but still have a server request/operation ID. Assertion events contain only safe counts/versions, not body contents.
- The adapter maps only known constraint/guard failures to conflict/precondition errors; other failures are not mislabeled as user mistakes. Return counts/results only after the batch succeeds.

The event metadata constraint is a physical refinement of the approved activity table, not a new business entity. Its exact SQL must be reviewed and tested on the actual D1/Sites adapter. In particular, no intervening write may overwrite `changes()` before its assertion, expected multi-row counts must be explicit, and nullable CHECK behavior must not bypass guards. A synthetic forced-failure test must show root, children, events and receipt all roll back. If the adapter cannot support this, obtain design approval for a replacement; do not use application “check then write” as a concurrency substitute.

### Retry lifecycle

```text
new key → atomic reservation → bounded work → guarded atomic commit → completed
              │                    │                                  │
              └ duplicate → 409    └ transient failure → retryable    └ same body → replay
expired lease → guarded generation increment → replacement worker
old generation attempting to commit → failed assertion / rollback
```

Propose a 60-second reservation lease for work bounded below that duration; the original 24-hour key expiry never extends on retry. Completed replay requires the same fingerprint and current authorization; a changed body returns 409. Concurrent/active reservations return retry-after rather than launch a second scan. A replacement worker increments the generation atomically, and every eventual write verifies it. A crash after commit but before response is recovered by replay, not a second business write. An uncertain client retry keeps the same key.

Do not auto-retry after the 24-hour horizon. Confirm whether the prior resource exists through authorized reads/operator reconciliation. Expiry cleanup must not remove live reservations while an authorized generation can still commit. Erasure invalidates associated replay data as part of the scoped deletion workflow.

### Quotas

Use shared atomic counters rather than per-process maps. Apply the API's approved hourly/daily/per-minute limits with explicitly aligned UTC windows. Fixed-window boundaries can permit bursts spanning two windows; document that limitation, and require approval for a stronger policy if needed. No unlimited fallback when counters fail.

For network identity HMAC rotation, choose the secret epoch from the bucket's window start and retain the prior secret only while its windows remain enforceable; rotation must not create a second allowance in the same window. Secrets never enter the database or logs. Quota consumption precedes work/replay as specified by the API. Partial consumption when another quota rejects a request may conservatively reduce allowance but must never create excess allowance.

## Operator workflow algorithms

| Operation | Required atomic behavior |
| --- | --- |
| Inquiry create/update | Save exact published consent version/receipt or reject; status/note/history changes use matching inquiry version. Success means saved, not emailed. |
| Pilot creation/activation | Create draft linked to inquiry; activation checks same-pilot agreement/access/payment arrangement and agreed 25-question revision. No payment or automatic renewal is inferred. |
| Question-set save | Insert full immutable revision/items, assert valid count and agreement tuple, then change the current pointer using question-set version. Preserve prior observation references. |
| Observation/outcome append | Validate provenance and NULL semantics; optional correction must target an existing current same-series record. Unique successor plus batch guards prevent branches. No cross-pilot corrections. |
| Improvement create/revise | Claim one of slots 1–3; new revision content has no inherited approval. Pointer/version update and revision insert succeed together. |
| Record approval/publication | Require external proof tied to that exact revision; publication must reference its valid approval. The server records evidence but never contacts a CMS. |
| Close pilot | Set terminal state and closure time with version check; establish approved retention deadlines. Reject normal edits thereafter; allow only the approved append-only correction/history paths. |

The server cannot independently prove that manually entered customer approval evidence is authentic. The UI must label it as operator-recorded and retain the reference for review, not present it as an authenticated customer signature.

## Report calculation and sharing

Read selected source records with a consistent generation context; validate same-pilot membership, current correction heads and matching source versions again during snapshot commit. For small pilot datasets, capture explicit source IDs/versions rather than an unbounded export. If concurrent changes invalidate the source set, retry report generation and show an evidence-changed message after bounded attempts.

For each question-set revision/platform/collection-condition group, calculate mention, recommendation, and citation rates separately: eligible successful runs with a non-NULL assessment form that metric's denominator; true assessments form its numerator. Preserve attempted/failed/unknown counts. Zero denominator produces NULL, not 0%. Do not average percentages with different denominators or treat repeats as independent buyer reach. Label manually collected evidence. Compare baseline/follow-up only with disclosed conditions; changed question sets are not silently pooled.

Referral visits and qualified leads come from their own outcome records, including definitions and time boundaries. Select an explicit source series and exclude superseded rows. Overlapping periods/sources do not get summed automatically. Freeze source IDs, calculation version, counts, limitations, and the exact public projection. A later correction creates a new snapshot.

Share issuance rereads the immutable snapshot, verifies operator authorization/review confirmation, generates 32 random bytes, persists only the hash with the seven-day expiry and reviewed digest, and returns the token once after durable commit. Losing that response requires metadata inspection/revocation/new issuance. Shared reads verify the capability and live revocation state in the authoritative query. Invalid, missing, expired, or mismatched tokens all return the approved generic 404. No third-party scripts or automatic link previews on confidential report pages.

### Report access and refresh decision

The approved API places the bearer token in a URL fragment, removes it after reading, and forbids persistent browser storage. With only in-memory possession, a full browser reload loses access even though the saved report still exists. That must not be silently described as satisfying PRD AC-03's refresh requirement.

Historical alternatives considered in UX review:

1. **Preserve seamless refresh:** amend the API with a narrowly report-scoped, expiring HttpOnly session established from the capability. This requires explicit API/DB review of session hashes/storage, expiry, revocation, cookie scope, and shared-read authentication. No new session endpoint/table is authorized by this LLD.
2. **Preserve the current bearer-only contract:** explain that full reload requires reopening the original link. This needs explicit approval of the affected customer-report acceptance criterion; persistent audit reports already reload by their unlisted ID.

Option 1 was selected through the explicit approval of AMEND-001 (DEC-011), which supplies the endpoint/table/cookie details. Option 2 was not selected. The paragraph above describing the need for separate approval is historical; the amendment now provides that design approval, not implementation authority. Do not persist the original link token, leave it in the address bar, or add customer accounts.

## Retention, deletion, and recovery

Use the approved database retention table as the single source of truth. Compute deadlines server-side: days are UTC 24-hour intervals; 12 months means a UTC calendar-month addition, clamped at month end. Semantic human-activity events alone extend inquiry retention. Read-time expiry enforcement is independent of daily cleanup.

Propose bounded maintenance batches of at most 100 candidate records, with a persisted cursor and a short execution deadline validated against the chosen scheduler. Use a separate approved maintenance identity, never a public route or an implicit privilege granted to every visitor. Scheduler activation and credentials remain operational approvals; no automation is being created now.

For privacy erasure, verify authority and approved scope; persist the minimal deletion obligation in the independently protected recovery ledger before purging source data. Revoke report access and block new writes/reads for resources undergoing erasure. Traverse linked reports, replay receipts, notes and dependency records; check whether an inquiry is still required by another retained pilot. Commit progress per bounded batch; retry by deletion-record state without widening scope. Raw-response/citation expiry preserves only permitted observation metadata with an explicit purged marker. Log counts and safe reason codes, not erased content.

If the independent ledger is unavailable, deny affected access and flag the unfinished erasure; do not claim complete deletion or permit a restore that could resurrect data. Ledger storage, encryption, cost, and access controls still require provider/operating review.

Recovery uses a separately approved runbook and the approved target of no more than 24 hours lost data / one business day to recover. Before enabling service after restore, replay erasures, revoke all restored report shares, reconcile current operator authorization, invalidate old sessions as supported, reconcile retry leases, and run integrity/expiry checks. A restore may overwrite newer records and requires explicit operational approval. No backup or recovery capability has been demonstrated by this documentation task.

## Verification gates and remaining decisions

| Gate | Required evidence before implementation acceptance / launch |
| --- | --- |
| Identity | Forged identity headers rejected; direct origin bypass impossible; inactive operator rejected on every protected route; production mock identity disabled |
| Transport | Private/mapped IPv6, metadata, DNS rebinding and redirect attacks blocked at actual connection; deadlines and decoded-byte limits tested |
| Atomic writes | Forced zero-row guard and final-assertion failures roll back all rows; competing leases, corrections and ETags produce one valid result |
| Evidence | 25-question activation, three improvement slots, exact revision approval, correction history and NULL-aware calculations verified |
| Privacy/reporting | Public/shared projection leak tests; token not stored/logged; authoritative revocation; refresh decision resolved and acceptance tested |
| Retention/recovery | Fake-clock cleanup, shared-inquiry dependencies, interrupted erasure and restore-with-erased-data tests pass |
| Runtime | Actual Vinext/Worker routing, server-only boundaries, database binding/constraints, trusted ingress, scheduler and recovery access validated |

No tests, scans, migrations, deployments, or production probes are claimed as completed. The checks above are the acceptance targets for the later approved implementation plan. Documentation validation is not security certification.

UX and the report-access amendment are approved under DEC-010/011. Implementation is active under DEC-012; see the [evidence register](../implementation/baseline.md), not historical design text, for current results. Provider/identity/egress/recovery verification, full workflow implementation and launch readiness remain incomplete.
