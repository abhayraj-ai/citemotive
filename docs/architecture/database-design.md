# Database design

Version: 0.1. Prepared: 2026-09-23.

Effective design: **v0.2 = approved base v0.1 plus [AMEND-001 v0.1](report-access-amendment.md)** (DEC-011). The amendment adds `report_sessions` and its explicit relationships, indexes, retention and recovery rules, bringing the logical application-table count to 23. This base remains the historical 22-table specification; read both documents together.

Status: **Approved on 2026-09-23 (DEC-008).** The founder replied “yes” to the database-design approval request, including the retention defaults. This is the approved data-model design for [API design v0.1](api-design.md), [product requirements](../product-requirements.md), and [HLD direction](hld.md). It implements no schema and runs no migrations. Existing exploratory database code is not ratified by this approval. See the [decision log](../decision-log.md).

## Approved database choices

The founder approved:

1. One relational application database per environment, with a SQLite-compatible design suitable for the provisional D1 direction. No separate analytics database, vector database, or customer tenancy layer in v0.1.
2. Separate public technical audit records, private inquiry/pilot records, and immutable customer-safe report snapshots.
3. Versioned questions and page changes; append-only observations, outcomes, and approval evidence, with explicit corrections rather than silent replacement.
4. Server-enforced operator access, database relationship constraints, hashed report tokens, and transactional retry/concurrency protection.
5. The retention defaults and controlled deletion/recovery process below, including 90-day free audits, 180-day unconverted inquiries, and 12 months of closed-pilot records.
6. Reviewed migrations, isolated development/test data, and a tested backup/restore procedure before launch.

Approval covers this design, not provisioning, applying SQL, deleting existing data, purchasing services, or deploying. Final provider, data location, identity integration, costs, and operational tooling still need their own review. Retention periods are approved product defaults, not claims about legally required periods; applicable contractual/privacy requirements must be reviewed before launch.

## Storage direction and limits of the evidence

Use relational rows for identities, relationships, workflow state, and queryable evidence. Use schema-versioned JSON only for bounded structured payloads such as audit findings and frozen report content. Do not store a whole mutable customer workspace as one JSON document.

Cloudflare documents D1 foreign-key enforcement and transactional statement batches. These support the proposed relational/atomic-write direction, but do not prove that the existing Sites integration exposes every required capability. The LLD must validate the actual binding and guarded-write implementation. A conditional update affecting zero rows must not be mistaken for a SQL error or allowed to commit unrelated writes. [D1 foreign keys](https://developers.cloudflare.com/d1/sql-api/foreign-keys/), [D1 database methods](https://developers.cloudflare.com/d1/worker-api/d1-database/).

No PostgreSQL-specific row-level security, interactive transaction API, automatic encryption of individual fields, or provider backup entitlement is assumed. Database access is through trusted server code, never a browser database credential. Raw database access remains privileged and can read private data; an application allowlist does not protect against a compromised database credential.

## Relationship map

```text
public_audits ── optional reference ── inquiries ──< inquiry_notes
                                         │
                                         └──< pilots
                                               ├──< pilot_agreements
                                               ├──< question_set_revisions ──< question_items
                                               │                                └──< observations
                                               │                                      └──< observation_citations
                                               ├──< improvements (up to 3)
                                               │       └──< improvement_revisions
                                               │                ├──< change_approvals
                                               │                └──< change_publications
                                               ├──< outcomes
                                               └──< report_snapshots ──< report_shares

operators identify record authors; consent_versions identify inquiry consent text.
idempotency_records, rate_limit_buckets, activity_events and deletion_records
support retry safety, abuse controls, traceability and controlled erasure.
```

One inquiry may lead to more than one separately agreed pilot. This does not create an automatic renewal or authorize a second sale. Every child record belongs to exactly one pilot, and all cross-record links are checked against that pilot. There is no customer login or independently administered customer organization in the approved API.

## Types and common fields

- Primary IDs: opaque TEXT identifiers generated from at least 16 cryptographically random bytes, not sequential numbers or assumed-random timestamps. External report capabilities use 32 random bytes as approved in the API.
- Database timestamps: UTC epoch milliseconds stored as INTEGER; the API renders ISO-8601. Business start dates are validated `YYYY-MM-DD` text, not inferred timestamps.
- Integers represent booleans with CHECK constraints limiting them to 0/1; observation assessments additionally allow NULL. Enum columns use explicit CHECK constraints. Required fields use NOT NULL.
- Every authored record has `created_at` and `created_by_operator_id` where applicable. Observation/approval/publication event times are separate from the time the operator entered them.
- Mutable resources have `version >= 1` and `updated_at`. Immutable revisions have their own IDs, revision numbers and creation metadata; a revision number is not an optimistic-lock version.
- Text and JSON have application validation and feasible database bounds. API character limits and UTF-8 byte limits remain distinct. JSON includes a schema version and is never trusted as pre-sanitized UI content.
- Parent keys used in composite foreign keys have matching UNIQUE constraints. Composite relationships include `pilot_id`, even when the child also has a globally unique ID, to prevent cross-pilot links.

## Logical schema

The fields below are the proposed logical schema. Common author/time fields above are omitted from some rows for readability. Executable SQL, indexes with exact syntax, triggers, and migration files follow only after implementation approval.

### Access, audits, and inquiries

| Table | Key fields | Constraints and purpose |
| --- | --- | --- |
| `operators` | `id`, `identity_issuer`, `identity_subject`, `display_name`, `active`, `version` | UNIQUE issuer/subject pair; never identify an operator solely by an unverified email. No password or provider access token stored. Bootstrap, additions, and reactivation require a separately authorized operational procedure; no public API grants this role. |
| `public_audits` | `id`, `website_origin`, `status`, `checked_at`, `check_version`, `findings_json`, `limitations_json`, `expires_at` | `status` is complete/partial. Persist only the approved public-safe technical projection, not HTML downloads, contact extraction, credentials, or the caller's IP. Stable report on refresh until expiry; expired reads are unavailable even before physical cleanup. |
| `consent_versions` | `id`, `purpose`, `text`, `text_digest`, `published_at`, `retired_at` | Immutable published wording, with purpose limited to inquiry handling. Retirement prevents new acceptance but does not rewrite past evidence. Changing consent text creates a new version. |
| `inquiries` | `id`, `receipt_id`, `name`, `email`, `website_origin`, `challenge`, nullable `audit_id`, `consent_version_id`, `consent_accepted_at`, `status`, `version`, `last_meaningful_activity_at` | UNIQUE receipt ID; valid consent required. Contact email is not globally unique: distinct genuine inquiries are allowed, while idempotency prevents retry duplicates. Optional audit FK becomes NULL when the public audit expires; it is not ownership proof. Original submission/consent is not overwritten by qualification updates. |
| `inquiry_notes` | `id`, `inquiry_id`, `note`, optional `supersedes_note_id` | Private append-only qualification notes, maximum 4,000 characters. Corrections preserve history until applicable erasure. Same-inquiry correction links, with at most one direct successor. |

An inquiry status change and any accompanying note/history event commit together. `converted` requires an associated pilot; creating a pilot and marking the inquiry converted may be one atomic operation. No inquiry read endpoint is public. Contact updates required for privacy/correction requests use a reviewed maintenance process until an API revision is approved.

### Pilot scope and buyer questions

| Table | Key fields | Constraints and purpose |
| --- | --- | --- |
| `pilots` | `id`, `inquiry_id`, `customer_name`, `website_origin`, `scope_summary`, `status`, nullable `active_agreement_id`, nullable `current_question_set_id`, `question_set_version`, `version`, nullable `closed_at` | Status draft/active/completed/cancelled. Current pointers reference records in this pilot. Question-set lock version is separate from pilot resource version. Terminal status requires `closed_at`. |
| `pilot_agreements` | `id`, `pilot_id`, `revision`, `scope_reference`, `access_arrangement_reference`, `payment_arrangement_reference`, `agreed_start_date`, `confirmed_by`, `confirmed_at` | UNIQUE pilot/revision. Immutable external-agreement evidence, not a payment ledger or a signed contract generated by the API. Store references and minimum necessary confirmation details, not payment cards or credentials. |
| `question_set_revisions` | `id`, `pilot_id`, `revision`, `agreement_status`, nullable `agreed_by`, `agreed_at`, `agreement_reference` | UNIQUE pilot/revision. Every saved set is an immutable revision, including drafts. Agreement requires a new agreed revision and a complete evidence tuple; old observations keep their original revision. |
| `question_items` | `pilot_id`, `question_set_id`, `question_id`, `position`, `text`, `intent`, `language`, `market`, `research_notes` | Primary key pilot/set/question; UNIQUE set/position; position in 1–25. Stable question IDs may recur across revisions only for the same logical question; materially different questions get new IDs. Text/metadata is preserved per revision. |

Saving a set inserts its complete 1–25 items and advances the current pointer/version atomically. Agreement and activation require exactly 25 distinct question items; position constraints alone do not establish that count. Activation also requires a valid agreement record. These cross-row rules need guarded transactional validation, not a row-level CHECK pretending to count other rows.

An agreement change must not silently keep an outdated approval attached to a new question set or scope. Terminal pilots reject normal edits; permitted corrections append evidence/history without reopening or renewing the engagement.

### Evidence and improvements

| Table | Key fields | Constraints and purpose |
| --- | --- | --- |
| `observations` | `id`, `pilot_id`, `question_set_id`, `question_id`, `prompt_text`, `platform`, nullable `model`, `collection_method`, `search_mode`, `language`, `market`, `observed_at`, `run_status`, `source_reference`, nullable `response_text`, nullable `mentioned/recommended/cited`, nullable `failure_reason`, nullable `supersedes_id`, `correction_reason`, nullable `response_purged_at` | Composite FK to the exact question item. Method manual_ui/manual_api_record; run status success/failed/unavailable. Failed/unavailable means NULL assessments and a reason. Successful runs may still have unknown assessments. Response bounded to 64 KiB UTF-8. Record observed conditions without inferring model/market. |
| `observation_citations` | `id`, `pilot_id`, `observation_id`, `position`, `url`, optional `label` | Composite observation FK; UNIQUE observation/position. An observed citation URL is evidence, not permission for the server to fetch it. Store no embedded credentials; private/unshareable source details remain excluded from public reports. |
| `improvements` | `id`, `pilot_id`, `slot`, `current_revision_id`, `version` | Slot in 1–3 with UNIQUE pilot/slot enforces at most three logical improvements even under concurrency. Revision changes do not free a slot or create an additional improvement. Initial creation of container/revision is atomic. |
| `improvement_revisions` | `id`, `pilot_id`, `improvement_id`, `revision`, `page_url`, `rationale`, `proposed_change` | UNIQUE improvement/revision; same-pilot FK to improvement. Immutable proposal content; changing page/content creates a new revision. |
| `change_approvals` | `id`, `pilot_id`, `improvement_revision_id`, `customer_approver`, `approved_at`, `evidence_reference`, optional `supersedes_id`, `correction_reason` | External customer approval of exactly this revision; recorded author is the operator, not the customer. Corrections append and must stay within this revision. A new proposal revision has no inherited approval. |
| `change_publications` | `id`, `pilot_id`, `improvement_revision_id`, `approval_id`, `published_at`, `evidence_reference`, optional `supersedes_id`, `correction_reason` | Composite FK binds approval, revision, and pilot. Publication evidence cannot attach a different revision's approval. Record chronology and approval validity transactionally; this table never publishes content. |
| `outcomes` | `id`, `pilot_id`, `period_start`, `period_end`, `metric`, nullable `value`, `source_reference`, `method`, `definition`, `limitations`, nullable `missing_reason`, nullable `supersedes_id`, `correction_reason` | Metric ai_referral_visits/qualified_leads; period end after start; value NULL or nonnegative integer. NULL requires a missing-data reason. Define period boundaries/timezone in method metadata. Multiple sources stay separate and must not be summed blindly. |

Nullable `supersedes_id` relationships require a UNIQUE direct-successor constraint and same-pilot foreign keys. For observations, also require the same question revision; for outcomes, require the same metric/period/source series. A correction points to an already committed current record, never itself or a future record. That ordering, plus guarded insertion, prevents cycles/branches. Reads select records with no successor; historical records remain internally inspectable.

Improvement state is derived per revision: proposal exists → approved evidence exists → publication evidence exists. The current revision may be proposed while an older revision remains historically published. Reports must label both correctly. Approval/publication corrections are evidence corrections, not retroactive assertions that a customer approved new content.

### Reporting and operational records

| Table | Key fields | Constraints and purpose |
| --- | --- | --- |
| `report_snapshots` | `id`, `pilot_id`, `kind`, `period_start/end`, `snapshot_version`, `projection_schema_version`, `public_projection_json`, `private_evidence_manifest_json`, `content_digest`, nullable `corrects_report_id` | Immutable weekly/final snapshot. Same-pilot correction link. Exact frozen public projection is reviewed before sharing; raw responses, contact data, consent, private references, and operator notes are excluded. Snapshot version is 1 for this immutable resource; a corrected report gets a new ID. |
| `report_shares` | `id`, `pilot_id`, `report_id`, `token_hash`, `created_at`, `expires_at`, `reviewed_by_operator_id`, `reviewed_content_digest`, nullable `revoked_at`, `revoked_by_operator_id` | UNIQUE token hash; same-pilot report FK; expiry exactly creation + seven days. Store only a SHA-256 hash of the random 256-bit token, never the token/link. Approval ties to the digest actually reviewed. Revocation is one-way. |
| `idempotency_records` | `id`, `scope`, `key_digest`, `request_fingerprint`, `state`, `lease_generation`, `lease_until`, nullable `resource_type/id`, `response_status`, `response_json`, `expires_at` | UNIQUE scope/key digest. Scope includes endpoint and operator for private writes. Key/fingerprint uses keyed hashing; no raw request body/contact values in fingerprint material stored separately. State reserved/completed/retryable. Completed response is immutable and retained 24 hours. Share issuance excluded. |
| `rate_limit_buckets` | `rule`, `subject_digest`, `window_start/end`, `count`, `expires_at` | Composite primary key rule/subject/window; nonnegative count. Network-derived identifiers use secret-key HMAC and short retention, not raw IPs or unsalted hashes. Global and origin quotas use separate scopes. No raw report token as a bucket key. |
| `activity_events` | `id`, nullable `operator_id`, `action`, `resource_type/id`, nullable `pilot_id`, `occurred_at`, `request_id`, `metadata_json` | Append-only operational history. Metadata allowlist contains changed field names, versions, and safe reason codes, not full request/response bodies, contacts, tokens, or raw scraped text. Private evidence remains in its own tables. |
| `deletion_records` | `id`, `scope_type/id`, `reason_code`, `requested_at`, `authorized_by`, `state`, `completed_at`, `recovery_until` | Minimal erasure/recovery ledger: no copies of erased content. States requested/authorized/in_progress/completed/failed. Records scoped resource IDs and progress to make cleanup resumable and prevent resurrection during restore. Not exposed through the public API. |

The report's private evidence manifest records exact source IDs/revisions, filter conditions, calculation version, counts, unknown exclusions, and source digests where useful. Its source references intentionally are not hard foreign keys that would prevent source expiry: snapshot creation validates membership and captures the required evidence then. Once a source is purged, the manifest identifies it as unavailable; it must not pretend the original record remains retrievable. Snapshot content stays stable until the snapshot itself is erased.

All other ordinary parent-child relationships use foreign keys with deletion restricted by default. The optional inquiry-to-audit association uses SET NULL. Any future cascade must be narrowly specified, tested, and limited to an explicitly authorized erasure scope; no broad delete-customer cascade is assumed.

## Access and consistency rules

1. Public audit reads select only audit projection columns and reject expired records. Inquiry creation returns only its saved receipt; no public inquiry lookup or list.
2. Operator identity and active allowlist membership are rechecked on every request, including idempotency replays. All approved operators can access all pilots; row separation here prevents mistakes, not independent tenant administration.
3. Shared reads require matching token hash, report ID, unexpired time, and no revocation in the same authorization query. Read only `public_projection_json`, never the private manifest or a join to contact tables.
4. Authorization/revocation decisions and state-changing preconditions must use current authoritative database state. No stale allowlist/share caches or eventually consistent read path may allow access after completed revocation. Exact provider read semantics are an LLD verification item.
5. One atomic unit includes the resource write, required related evidence, activity event, and completed idempotency receipt. Audit network fetches happen outside the transaction after a reservation; no transaction is held while fetching websites.
6. Concurrency updates require matching versions and verified row counts. If a guard fails, the entire business operation fails; no note/approval/report may be inserted as an orphan side effect. A database batch alone is not sufficient unless every guard is wired into its outcome.
7. Append-only history protects against accidental edits through the application, not a database administrator. Authorized privacy erasure overrides ordinary immutability and must be reflected in snapshots, manifests, retry receipts, and backups/recovery controls.

For lost responses, idempotency returns the original stored status/body only to the properly authorized scope. Private replay bodies remain private and expire within 24 hours; they can contain personal information and are included in erasure searches. Public inquiry replay contains only receipt metadata. A crashed reservation can be taken over only with a new fencing generation, ensuring a late former worker cannot commit another resource. Final SQL guards and crash tests belong to LLD/implementation.

Report generation reads a consistent source set, computes the allowlisted snapshot, and validates unchanged source heads/versions when saving. If evidence changes during generation, retry rather than freeze an inconsistent mixture. Superseded records are not double-counted; each metric excludes its own unknown assessments and declares its denominator. An old snapshot is not recalculated from today's data.

## Index plan

In addition to primary/unique constraints and indexes on foreign-key child columns:

| Query | Proposed index |
| --- | --- |
| Inquiry inbox and status filters | `(created_at, id)` and `(status, created_at, id)` |
| Pilot lists and inquiry association | `(created_at, id)`, `(status, created_at, id)`, `(inquiry_id, created_at, id)` |
| Question-set history | UNIQUE `(pilot_id, revision)`; question lookup via composite primary key |
| Pilot observations by time/platform/question | `(pilot_id, observed_at, id)`, `(pilot_id, platform, observed_at, id)`, `(pilot_id, question_id, observed_at, id)` |
| Correction head lookup | UNIQUE non-null `supersedes_id` within the relevant table/series |
| Outcome/report history | `(pilot_id, period_start, id)` / `(pilot_id, created_at, id)` |
| Share lookup and operator listing | UNIQUE `token_hash`; `(report_id, created_at, id)` |
| Cleanup | `expires_at` for expiring tables; pilot `closed_at`; inquiry `last_meaningful_activity_at` |
| Activity/recovery inspection | `(pilot_id, occurred_at, id)` and deletion `(state, requested_at, id)` |

Cursor pagination uses a deterministic indexed time/ID pair, with validated filters and maximum 50 rows as approved in API v0.1. Do not add full-text indexes on raw model responses or contact fields in this MVP. Confirm query plans and row-read costs with realistic fixtures before launch; indexes are not performance guarantees.

## Approved retention and deletion policy

These periods were approved in DEC-008 and must appear accurately in customer-facing disclosures before launch. They govern this product database, not an unreviewed contract/accounting system. No real records are being removed by this design task.

| Data | Approved default | Result at expiry |
| --- | --- | --- |
| Free audits | 90 days after creation | Public read unavailable; remove stored findings. Inquiry audit association becomes NULL. A previously selected finding may survive inside a retained pilot snapshot under that pilot's policy. |
| Unconverted inquiries and notes | 180 days after last meaningful human handling; creation if never handled | Delete contact/challenge/notes/consent linkage. Page views, automated jobs, or unsolicited repeat traffic do not extend retention. |
| Draft pilots without engagement | Review after 90 inactive days; expire after 180 inactive days absent a documented agreement | Controlled removal of draft and related private records when no other pilot requires them. |
| Active pilots | For the active engagement; review after 90 inactive days | No silent deletion of active delivery data. Founder resolves stalled status/retention; an active flag must not become an unnoticed indefinite archive. |
| Closed/cancelled pilot core records, linked contacts, approvals, reports | 12 months after closure | Revoke links, then delete that pilot's private records/snapshots. Keep a shared inquiry only while another retained pilot requires it. |
| Raw model response text and citation payloads | 90 days after pilot closure, or earlier verified erasure request | Purge raw payload; preserve observation metadata/assessments until core expiry, label evidence availability and record `response_purged_at`. Snapshot projections exclude raw responses by default. |
| Share access | Seven days from issuance (already API-approved) | Deny reads at expiry; retain token hash/revocation metadata only while its report is retained. |
| Idempotency | 24 hours from reservation | Remove response/fingerprint record after safely resolving any in-flight operation; retries after expiry are not guaranteed deduplicated and must not be automatic. |
| Rate counters | Current enforcement window plus at most 24 hours | Remove bucket and derived network identifier. Derived IDs and daily rotating secrets must not reset a live quota window at rotation boundaries. |
| Routine technical logs | 30 days | Delete redacted operational logs; actual provider logging/retention must be verified. |
| Activity history | Pilot/inquiry-linked events expire with that subject; unlinked security events 90 days | Delete or retain only genuinely non-identifying aggregates. IDs alone must not be described as anonymous. |
| Consent wording | While referenced, then 12 months after retirement | Preserve the wording without retaining deleted people's acceptance records. |
| Backups and recovery ledger | Proposed maximum backup window 30 days; minimal deletion ledger through that window plus one day after erasure | Backups age out; deleted records must never be reintroduced into live service by restoration. |

The privacy/contract review may require a documented exception with purpose, scope, owner, and review/expiry date. No blanket indefinite hold. Founder approval is required for material retention changes; this document makes no claim of legal compliance.

Deletion is a scoped maintenance workflow, not an unapproved new public delete endpoint: verify requester authority, identify affected inquiry/pilot/report/source and replay records, review the scope, revoke shares, record recovery obligations, delete in dependency order, verify completion, and retain only minimal deletion metadata. Never treat possession of a public audit ID or report link as proof of customer identity.

Physical cleanup is proposed as a bounded daily maintenance run after launch approval; the scheduler/provider and exact implementation need LLD and operating approval. Expiry access checks do not wait for cleanup. Monitor overdue cleanup and report failures. A soft-delete flag by itself is not erasure.

## Migration and recovery plan

### Migrations

- Separate development/test/production databases. Use synthetic fixtures only outside approved production; no automatic copying of customer data into development.
- Versioned, reviewable SQL migrations with checksums and a migration ledger. Source-control setup remains a separate approved action; this turn does not initialize Git.
- Before the first migration, inventory the exploratory database and distinguish synthetic data from any real records. Do not drop or overwrite an unknown database to make the schema fit.
- Prefer additive changes, backfill in bounded batches, validate constraints and API compatibility, then separately approve destructive cleanup. Rehearse migrations and recovery on disposable synthetic databases.
- Verify foreign keys, uniqueness, counts, lifecycle guards, and query plans after migration. A failed migration must not be reported as successfully deployed. Never edit a previously applied migration in place.

### Backups and restoration

Propose a recovery target of at most 24 hours of lost data and service recovery within one business day. These are launch-readiness targets, not contractual uptime or recovery promises. The selected provider must demonstrate an achievable procedure before live customer data is accepted.

D1 documents point-in-time recovery, with plan-dependent history of seven days on the Free plan or 30 days on the Paid plan; restoring overwrites the selected database in place. This does not establish which controls or plan are available through Sites. Verify the actual integration before promising recovery or purchasing additional backup storage. [D1 Time Travel and backups](https://developers.cloudflare.com/d1/reference/time-travel/).

The recovery runbook must cover:

1. Verified encrypted storage/access for backups or exports, approved location and retention, and a restore drill with synthetic data. No database dumps, secrets, or real customer fixtures in the repository.
2. A known recovery point before material migrations and explicit approval before any destructive production restore. Record and reconcile the writes that would be lost.
3. An independently protected minimal deletion ledger that is not rolled back with the restored database. Its storage/access/cost choice is pending; without a working ledger or an equivalent verified erasure-reconciliation mechanism, recovery is not launch-ready.
4. Before serving restored data: replay erasures, revoke all restored report links, invalidate old sessions where supported, and reconcile the operator allowlist against current authorization. Fail closed until these checks finish; restoration must not reactivate revoked access.
5. Verify data integrity, report rendering, inquiry persistence, retry records, timestamps and expiry. Backups containing erased records stay isolated and age out within the approved window; never claim immediate removal from every backup if the provider cannot deliver it.

Provider encryption, residency, export permissions, backup visibility, and cleanup guarantees are unverified deployment properties, not completed features. Unmet requirements require a revised provider/operational proposal before launch, not silent weakening of the design.

## Acceptance checks for implementation

- Reject cross-pilot foreign keys, missing parents, duplicate improvement slots, invalid enums, and negative outcome values.
- Demonstrate that a 24- or 26-question set cannot become agreed/active, while valid 25-question revisions preserve earlier observations.
- Race two updates, two correction writers, and repeated idempotent creates; verify one valid result, coherent history, and no half-committed side effects.
- Verify a new change revision has no inherited approval and publication references that exact approved revision.
- Test private-data exclusion from both audit and pilot-report projections; verify token absence from database plaintext, logs, URLs sent to servers, and retry records.
- Verify immediate authorization failure after link/operator revocation, including retry reads and any provider caching/replication behavior.
- Verify NULL/zero/false distinctions, superseded evidence exclusion, immutable snapshots, source expiry labeling, and report denominators.
- Exercise retention with a fake clock, including shared inquiry dependencies, expired links, raw-evidence purge, idempotency purge, and failed/resumed deletion.
- Restore a synthetic backup containing subsequently erased data and revoked links; prove neither becomes accessible after recovery.

## Alternatives and next approval

Keeping all data in generic JSON would reduce the number of tables but make relationship integrity, correction history, and leakage prevention harder to verify. A separate data warehouse/vector store is unnecessary for the approved workload. This proposal instead uses ordinary relational records and a small number of deliberately frozen JSON projections.

The number of rows and response sizes, not just the number of pilots, will drive storage. For illustration, 900 observations at the maximum 64 KiB raw response size are about 56.25 MiB per pilot before other fields, indexes, and backups. This is a sizing illustration, not an approved collection cadence or cost estimate.

UX v0.1 (DEC-010) and AMEND-001 v0.1 (DEC-011) are approved. Report-session storage is part of the effective database design through that amendment. The [implementation/verification plan](../implementation-plan.md) is now active under DEC-012. Schema generation and isolated synthetic verification are progressing; this document is the complete target model, not a claim that all tables or live migrations exist.
