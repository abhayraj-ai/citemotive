# API design

Version: 0.1. Prepared: 2026-09-23.

Effective design: **v0.2 = approved base v0.1 plus [AMEND-001 v0.1](report-access-amendment.md)** (DEC-011). The base below remains the historical contract; the amendment takes precedence for report cookie access, session exchange/close endpoints, related responses, and retry/rate-limit exceptions. Bearer-only wording below no longer excludes the explicitly approved report-session alternative.

Implementation reference: [OpenAPI JSON](openapi.json), [editable source](openapi-source.mjs) and [verification/limitations](../implementation/api-contract.md) describe the current local services. [Saved public audit retrieval](../implementation/saved-public-audits.md) is locally implemented; production remains disabled and successful live-audit creation is not implemented. The machine-readable contract does not supersede this approval record.

Status: **Approved on 2026-09-23 (DEC-007).** The founder replied “Approved” to the API v0.1 review, including the seven-day report-sharing model. Based on the approved [product requirements](../product-requirements.md) and [HLD direction](hld.md). This is an approved design contract, not documentation of working endpoints. Approval does not authorize application implementation, provider configuration, or database changes. See the [decision log](../decision-log.md).

## Approved API choices

The founder approved these API choices:

1. A versioned JSON API, `/api/v1`, within the single application.
2. Account-free public audits and inquiry submission; allowlisted, authenticated operators for all customer management.
3. Public-data-only audit reports accessed through unlisted identifiers. Confidential pilot reports shared only through explicitly issued, revocable, seven-day bearer links to reviewed snapshots.
4. Operator-recorded questions, observations, customer approvals, publication evidence, and outcomes; no automated AI collection, customer-site changes, email, or payments.
5. Durable writes, retry protection, optimistic concurrency, bounded requests, and explicit partial/unknown results.

The seven-day sharing duration and initial numerical limits below are included in this design approval. Limits still require runtime validation as specified below; material revisions require approval. Database layout, identity-provider selection, algorithms, screen design, and implementation remain separate gates.

## Conventions

- HTTPS in production. JSON request/response bodies; UTC ISO-8601 timestamps. Dates and reported markets are explicit, not inferred from the operator's device.
- IDs are opaque strings. Audit and report identifiers must contain at least 128 bits of cryptographic randomness; IDs never grant operator access.
- Success envelope: `{ "data": ..., "requestId": "..." }`. Lists also return `page: { nextCursor: string | null }`.
- Errors use `{ "error": { "code": "...", "message": "...", "retryable": false, "fieldErrors": [] }, "requestId": "..." }`. A field error has `field` and `message`. No stack traces, raw upstream bodies, or sensitive values in errors.
- Creates return `201`; reads/updates return `200`; revocation returns `204`. Failed persistence never returns success.
- List queries accept opaque `cursor` and `limit` (default 20, maximum 50), use stable ordering, and validate allowed filters. No unbounded export endpoint in v0.1.
- Unknown fields are rejected on writes. Nullable measurement fields distinguish unknown from zero or false. Schemas use explicit allowlists, not direct database-object serialization.
- Mutable operator records expose an integer `version` and corresponding ETag. Updates require `If-Match`; missing preconditions return `428`, stale ones `412`. Changes and history commit atomically.
- Public responses and all private responses use `Cache-Control: no-store`. Report pages use `noindex` and `Referrer-Policy: no-referrer`; neither is an authorization control.

## Authentication and access

| Surface | Access | Boundary |
| --- | --- | --- |
| Create/read free audits | No account; abuse limits | Only technical observations about a public website; no contacts, notes, raw HTML, or pilot records |
| Submit inquiry | No account; abuse limits | Create-only; receipt does not expose the stored contact record |
| `/operator/*` | Valid server-verified identity AND active operator allowlist entry | One internal operator role initially; no public registration granting access |
| Shared pilot report | Valid, unexpired, unrevoked bearer capability for that snapshot | Customer-safe snapshot only; no workspace access or ability to approve/edit changes |

Operator sessions use secure, HttpOnly, same-site cookies. State-changing session-authenticated requests require an anti-CSRF token and same-origin validation. CORS is not opened to arbitrary sites. Session issuance/logout follow the selected identity provider; its exact integration is an LLD/provider approval item, not an invented custom password system.

Every operator endpoint checks authorization server-side, including ownership/relationship constraints between the requested pilot and nested resources. One role means authorized internal operators can access all pilot records; customer accounts and multiple independent customer workspaces are not included.

Public audit report IDs make those reports unlisted, **not confidential**. Only a defined public-data projection is readable; public report enumeration/listing is unavailable. If confidential audits become a requirement, that needs a revised access design.

For pilot reports, propose a 256-bit random token in a URL fragment. The browser reads the fragment, removes it from the address bar, and sends the token in an `Authorization: Bearer` header. Tokens must not appear in query strings, analytics, logs, persistent browser storage, or response referrers. Persist only a token hash. A shared report page must exclude third-party scripts. Exact reload/session behavior is subject to UX/LLD review.

**Accepted tradeoff (DEC-007):** anyone holding a pilot report link can read its reviewed content until expiry or revocation, including someone to whom it is forwarded. This is simpler than customer accounts but is not recipient identity verification. A later change to authenticated customer access requires revised design approval. Revocation cannot retract an already downloaded copy.

## Endpoint inventory

All paths below are relative to `/api/v1`. `Operator` means the full identity/allowlist/CSRF requirements above, not merely a hidden page.

| Method and path | Access | Contract / effect |
| --- | --- | --- |
| `POST /audits` | Public | Validate an origin, run bounded synchronous checks, persist and return a public-safe audit report |
| `GET /audits/{auditId}` | Public | Read the same public-safe report; no raw fetch content |
| `POST /inquiries` | Public | Save contact details and consent; return a receipt only |
| `GET /operator/me` | Operator | Return operator identity and capabilities for the workspace |
| `GET /operator/inquiries` | Operator | List summaries; optional validated status filter |
| `GET /operator/inquiries/{id}` | Operator | Read inquiry/contact and internal qualification history |
| `PATCH /operator/inquiries/{id}` | Operator | Update status or append a qualification note; never rewrite submitted consent |
| `POST /operator/pilots` | Operator | Create a draft pilot linked to an inquiry |
| `GET /operator/pilots` | Operator | Paginated pilot summaries; optional status filter |
| `GET /operator/pilots/{id}` | Operator | Read pilot details and current workflow state |
| `PATCH /operator/pilots/{id}` | Operator | Update scope/agreement record or lifecycle status with preconditions |
| `PUT /operator/pilots/{id}/question-set` | Operator | Save a new question-set revision; preserve earlier revisions |
| `GET /operator/pilots/{id}/question-sets` | Operator | Read paginated revision history, including agreement evidence |
| `POST /operator/pilots/{id}/observations` | Operator | Append an observation with provenance; may explicitly supersede an earlier observation |
| `GET /operator/pilots/{id}/observations` | Operator | List evidence; optional question, platform, date-range filters |
| `POST /operator/pilots/{id}/improvements` | Operator | Create one of up to three logical page-improvement records |
| `GET /operator/pilots/{id}/improvements` | Operator | Read changes and their revision/approval/publication history |
| `PATCH /operator/pilots/{id}/improvements/{changeId}` | Operator | Add a proposal revision, record matching customer approval, or record publication evidence |
| `POST /operator/pilots/{id}/outcomes` | Operator | Append a period-specific metric record with source; corrections explicitly supersede |
| `GET /operator/pilots/{id}/outcomes` | Operator | List sourced outcomes, keeping missing values explicit |
| `POST /operator/pilots/{id}/reports` | Operator | Create an immutable weekly or final report snapshot from selected saved evidence |
| `GET /operator/pilots/{id}/reports` | Operator | List report snapshots and sharing metadata; never return bearer tokens |
| `GET /operator/pilots/{id}/reports/{reportId}` | Operator | Review the exact customer-safe snapshot before sharing |
| `POST /operator/pilots/{id}/reports/{reportId}/shares` | Operator | Explicitly confirm review and issue a seven-day link; does not send it |
| `GET /operator/pilots/{id}/reports/{reportId}/shares` | Operator | List link IDs, creation/expiry/revocation metadata, without tokens |
| `DELETE /operator/pilots/{id}/reports/{reportId}/shares/{shareId}` | Operator | Revoke the link; preserve an audit event |
| `GET /shared-reports/{reportId}` | Bearer capability | Return only the snapshot bound to that valid capability |

The existing exploratory `/api/audit` and inquiry handlers are not approved contracts. Migration to these routes, if approved, belongs to the later implementation plan; no compatibility promise is made for an unpublished draft.

## Public contracts

### Audit

Request:

```json
{ "websiteUrl": "https://example.com" }
```

Accept only a public HTTPS origin, optionally with a trailing slash. Reject credentials, non-default ports, other paths, queries, fragments, and private/non-public destinations. The UI should explain that this is a homepage-level audit, not silently discard input. Destination validation applies to DNS results and every redirect as well as initial syntax; LLD must demonstrate a safe runtime-specific implementation before launch.

Response data:

```json
{
  "id": "opaque-audit-id",
  "websiteUrl": "https://example.com/",
  "status": "partial",
  "checkedAt": "2026-09-23T12:00:00Z",
  "checkVersion": "technical-readiness-v1",
  "findings": [
    {
      "code": "ROBOTS_ACCESS",
      "result": "unknown",
      "evidence": { "url": "https://example.com/robots.txt", "httpStatus": null, "observedAt": "2026-09-23T12:00:00Z" },
      "explanation": "The robots file could not be retrieved within the time limit.",
      "suggestedAction": "Check that the file is publicly accessible, then retry."
    }
  ],
  "limitations": ["This audit does not measure actual indexing, AI recommendations, or product reach."]
}
```

`status` is `complete` or `partial`; a finding is `pass`, `review`, or `unknown`. Missing optional resources are not automatically failures. A completed check does not imply a favorable finding. Evidence is a deliberately limited factual projection, not arbitrary scraped snippets. Findings must distinguish access eligibility from observed indexing; no fabricated score or AI visibility claim.

If meaningful evidence exists when a fetch fails, save a partial report. If no useful check can be completed, return `503 AUDIT_UNAVAILABLE` or `504 AUDIT_TIMEOUT`, not a success report. Unsafe destinations return `422 UNSUPPORTED_DESTINATION` without disclosing internal network details.

### Inquiry

Request fields: `name` (1–120 characters), `email` (valid format, maximum 254), `websiteUrl` (public HTTPS origin), `challenge` (1–2,000), and `consent: { accepted: true, textVersion: string }`. An optional `auditId` may associate a public audit; it does not establish ownership of that website or access to other records.

The consent version must match a version actually presented by the application. Record server receipt time and that exact version. Consent is to handle the inquiry, not an inferred marketing subscription. Exact consent/privacy wording requires UX and launch review.

Return only `{ receiptId, receivedAt, status: "received" }`, not email, notes, qualification status, or an inquiry-read link. Say the inquiry was saved; do not claim that an email, booking, or payment succeeded. An audit is not mandatory for inquiry submission.

## Operator resource contracts and invariants

All mutations record operator identity, server timestamp, and change reason where applicable. Evidence references are inert text/HTTPS links, not instructions to fetch arbitrary URLs. No file uploads or automated external writes in this version.

| Resource | Required business fields and rules |
| --- | --- |
| Inquiry update | `status`: `new`, `qualified`, `not_fit`, or `converted`; optional new `note` up to 4,000 characters. Conversion requires an associated pilot. Original submitted details and consent remain available. |
| Pilot | `inquiryId`, `customerName`, `websiteUrl`, `scopeSummary`; initial `status: draft`. An agreement record includes scope reference, agreed start date, payment arrangement reference, and who/when confirmed it. `active` requires this record and a customer-agreed 25-question set; it does not mean payment was collected by this system. Allowed transitions: draft → active/cancelled; active → completed/cancelled; terminal records are read-only except append-only corrections/history. |
| Question set | `questions` with stable question IDs, text (up to 1,000 characters), intent, language, market, and research/source notes; plus optional agreement evidence. Draft sets contain 1–25 questions; an agreed set contains exactly 25. Replacement creates a revision using `If-Match`; observations retain the original revision. Material question changes require new agreement evidence and must not be silently combined with earlier results. |
| Observation | `questionSetRevision`, `questionId`, exact `promptText`, `platform`, `model` (nullable if unknown), `collectionMethod` (`manual_ui` or `manual_api_record`), `searchMode`, language, market, `observedAt`, `runStatus`, source/provenance reference, response text when available, citation URLs, and separately assessed `mentioned`, `recommended`, `cited` (true/false/null). No API call is performed by recording manually supplied API evidence. Failed/unavailable runs use null assessments and an explicit failure reason; they are not negative observations. |
| Improvement | `pageUrl`, `rationale`, `proposedChange`, `revision`, and state (`proposed`, `approved`, `published`). At most three logical page improvements per pilot. Edits create revisions, preserving earlier content and approval/publication history. New revisions require fresh customer approval. Approval evidence identifies the exact revision, external customer approver, approval time, and evidence reference; the operator is recording externally obtained approval, not impersonating the customer. Publication requires that revision's approval and a publication timestamp/evidence reference. No endpoint publishes content. |
| Outcome | `periodStart`, `periodEnd`, `metric` (`ai_referral_visits` or `qualified_leads`), nonnegative integer `value` or null, source/method, qualification/attribution definition, and limitation notes. Null requires a missing-data reason. Corrections link `supersedesId`; never turn unavailable analytics into zero. No automatic analytics access. |
| Report snapshot | `kind` (`weekly` or `final`), reporting period, evidence record IDs, customer-facing summary, limitations, and optional prior snapshot being corrected. Server constructs an immutable allowlisted projection using records from this pilot only. Include selected findings, aggregate observations, approved-change summaries, and outcomes; exclude inquiry contacts, consent, internal notes, approval proof, private source references, and raw model responses by default. |

`searchMode`, model and market metadata may explicitly say `unknown`; do not invent them from the platform name. Operator assessment of mentions/recommendations/citations is labeled as manual, not presented as a verified automated classifier.

Repeated observations are allowed only as distinct actual runs; retrying the same submission must not duplicate a run. `supersedesId` must refer to the same pilot, and correction history remains visible internally. Read projections and report calculations use the latest non-superseded record, not both records.

Reports record denominators and filters for every calculated rate. Per-field unknown assessments and failed runs are excluded from that metric's denominator, with their counts disclosed; if the denominator is zero, the result is null. Baseline/follow-up comparisons must identify question revisions and collection conditions and label non-comparable samples. Referral visits and leads are separately sourced, not inferred from citations. No causal claim is generated from a simple before/after comparison.

### Report review and sharing

Creating a snapshot does not make it public. The operator reviews its exact projection, then submits `{ reviewed: true, snapshotVersion: 1 }` to issue a link. A correction produces a new snapshot; previous snapshots are not silently changed. Existing links to an outdated snapshot must be revoked explicitly if the report should no longer be shared.

Link creation returns `{ shareId, reportId, expiresAt, accessToken }` once, with expiry fixed at seven days in v0.1. Only the hash persists. If the response is lost, list sharing metadata, revoke the uncertain link, and issue another; never retrieve a plaintext token. There is no automatic retry for this endpoint. Revocation is repeat-safe for an existing authorized share. Expired, revoked, mismatched, or missing tokens return the same `404 REPORT_NOT_AVAILABLE` response without indicating whether a confidential report exists.

Sharing authorizes only read access to that snapshot; it does not send email, approve changes, grant customer identity, or authorize launch/outreach. Report retention is a separate DB/privacy decision; link expiry does not delete the underlying record.

## Retry safety, concurrency, and limits

Require a client-generated `Idempotency-Key` for `POST /audits`, `POST /inquiries`, and operator creates other than share issuance. Proposed key lifetime: 24 hours. A retry of the same accepted body returns the original status/body; a different body with the same scoped key returns `409 IDEMPOTENCY_CONFLICT`. Scope public keys by endpoint and high-entropy key, and private keys by endpoint/operator. Replayed public receipts contain no contact details.

Reserve keys atomically before work; concurrent duplicate requests return `409 REQUEST_IN_PROGRESS` with `Retry-After`. Accepted resource writes and completion receipts must be committed consistently. Transient failures before a resource is created may be retried; the LLD must define crash recovery, reservations, and atomic persistence so retries never create duplicate records. Rate controls still apply to replays.

PUT/PATCH uses optimistic concurrency. An initial question-set PUT uses `If-None-Match: *`; subsequent revisions use `If-Match`. Improvement actions and pilot transitions validate the current version in the same transaction as their updates. No last-write-wins behavior for customer approvals.

Proposed initial limits, to validate against the chosen runtime before implementation approval:

| Control | Proposed bound |
| --- | --- |
| Public request body | 16 KiB |
| Operator request body | 128 KiB; a recorded response is at most 64 KiB; oversized evidence is rejected, not silently truncated |
| Free scans | 5 per network identity per hour, 2 per destination origin per hour, 100 globally per day |
| Inquiry submissions | 5 per network identity per hour, 100 globally per day |
| Operator traffic | 120 requests per operator per minute |
| Public report reads | 60 per network identity per minute |
| Audit fetches | Homepage, robots.txt, and one sitemap; maximum 3 redirect hops per resource; 5 seconds per request, 20 seconds total |
| Download budget | Maximum 1 MiB decoded per resource and 3 MiB total; no recursive sitemap/page crawling |

Network identity is a privacy-preserving derived identifier based on trusted ingress metadata, not an arbitrary client-supplied forwarding header. Storage/rotation/retention and NAT/shared-network effects need DB/LLD review. Shared report reads are rate-limited without storing plaintext tokens in counters or logs. These are starter abuse bounds, not service-level promises or permission to spend; quotas and permitted runtime must be verified before launch.

## Errors and recovery

| HTTP status | Examples | Expected behavior |
| --- | --- | --- |
| 400 / 415 | Invalid JSON / unsupported media type | Fix request; preserve form input |
| 401 / 403 | Missing operator session / authenticated but not allowlisted | Sign in or request operator authorization; no confidential response data |
| 404 | Missing resource or inaccessible shared report | Generic unavailable state; never reveal confidential existence |
| 409 | Idempotency conflict, processing duplicate, invalid workflow transition | Explain conflict; retry only when explicitly retryable |
| 412 / 428 | Stale version / missing concurrency precondition | Refresh current record and review before resubmitting |
| 413 / 422 | Excess size / validation or unsupported destination | Field-level correction; no silent truncation |
| 429 | Abuse/traffic limit reached | Return `Retry-After`; preserve inputs |
| 500 / 503 / 504 | Unexpected failure / temporary unavailable / audit deadline | Safe message and request ID; bounded retry with the original idempotency key where supported |

No automatic retries for state changes without a defined idempotency/precondition contract. UI error messages must not claim successful persistence after uncertain results; reconcile through the supported retry/read path.

## Verification requirements for later implementation

- Verify every operator route rejects anonymous and non-allowlisted identities; nested IDs cannot cross pilot boundaries.
- Assert public projections never contain inquiry fields, raw website HTML, private evidence, internal notes, or credentials.
- Test share expiry, revocation, wrong snapshot/token, token-redacted logs, and missing-token responses.
- Test SSRF destinations, redirects, DNS changes, time/size limits, and partial evidence without invented results.
- Test inquiry/audit retries, concurrent duplicate writes, persistence failure, lost responses, and stale-version conflicts.
- Verify 25-question agreement, maximum three improvements, revised-change reapproval, and approval before publication recording.
- Verify immutable snapshot content, supersession handling, missing metrics, denominators, and incomparable before/after labeling.
- Confirm an inquiry receipt means saved only; share issuance means link created only; no endpoint sends outreach, charges money, or edits a customer website.

## Alternatives and next gates

- **Customer login instead of bearer links:** stronger recipient identity and access management, but adds onboarding and identity scope. Choose this now if link forwarding is unacceptable.
- **Asynchronous audit jobs:** useful for larger/deeper scans, but require status polling and a queue; outside the approved bounded synchronous direction.
- **Automated observation providers:** can reduce manual work, but require separate methodology, provider, privacy, and cost approval; absent from this API.

UX v0.1 (DEC-010) and AMEND-001 v0.1 (DEC-011) are approved. The effective API is this base plus the amendment. The [implementation/verification plan](../implementation-plan.md) is now active under DEC-012. OpenAPI and complete contract coverage remain implementation deliverables; provider/cost and runtime capabilities must still be resolved before live use.
