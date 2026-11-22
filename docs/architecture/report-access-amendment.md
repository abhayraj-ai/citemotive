# AMEND-001: Refreshable confidential reports

Version: 0.1. Prepared: 2026-09-23.

Status: **Approved on 2026-09-23 (DEC-011).** The founder replied “yes” to the explicit joint request for UX v0.1 and this separately identified amendment. This amendment changes [API base v0.1](api-design.md), [database base v0.1](database-design.md), and [LLD base v0.1](lld.md), supporting approved [UX v0.1](../ux-design.md). Those base documents plus AMEND-001 constitute effective technical design v0.2; this amendment takes precedence only for the report-access changes stated here. No code or schema is changed by recording approval.

## Reason and decision

PRD AC-03 requires reports to remain accessible after refresh. The approved API removes the shared token from the URL and disallows persistent browser storage, so memory-only authorization disappears on full reload. Recommend exchanging the original link capability for a separate, short-lived, report-scoped HttpOnly cookie session. This preserves refresh within its validity period without creating customer accounts.

The new endpoints, cookie behavior, one added table, expiry/retention, security controls, and UX tradeoffs below are approved. Approval modifies only report access; operator sessions, business scope, seven-day share expiry, and private/public report projections otherwise remain unchanged. Implementation, hosting and spending remain unapproved.

## Approved customer behavior

1. Customer opens `/reports/{reportId}#token=...`. The server receives no fragment and renders a non-confidential shell.
2. First-party code reads the token into memory and immediately removes the fragment from history. No third-party scripts, analytics, resource hints to external origins, or link-preview fetches on this page.
3. The page exchanges the bearer token for an independent report session through the same-origin endpoint below, then discards its in-memory token. Only the browser-managed HttpOnly session cookie persists.
4. A same-origin report read verifies the cookie, report, parent share and expiry. Refresh repeats that read without requiring the original token or a customer login.
5. Session expires at the earlier of issuance + 24 hours, parent share expiry, or report retention/deletion boundary; no sliding renewal. An expired session can be replaced only by reopening a still-valid original link. Link expiry itself is never extended.
6. The customer may close this browser's access to this report. The operator may revoke the original share, invalidating every session derived from it on subsequent reads.

Anyone holding the original link can still create a session until it expires/revokes. Sessions do not verify recipient identity. A shared browser can retain report access for up to 24 hours even after a tab/browser closes; disclose that explicitly. Neither revocation nor closing access retracts a copy already viewed or saved.

## Approved API changes

All paths relative to `/api/v1`; retain the existing JSON/error envelopes and no-store policy.

| Endpoint | Approved contract |
| --- | --- |
| `POST /shared-reports/{reportId}/session` | Requires original valid `Authorization: Bearer` capability, exact same-origin request and JSON body `{}`. Atomically create session, return `201` with `data: { expiresAt, csrfToken }` and Set-Cookie. Never return the session secret in JSON. Read-only report authority only. |
| `GET /shared-reports/{reportId}` | Retain existing bearer access; add the matching report cookie as an alternative. For cookie-authenticated reads return the unchanged report projection under `data`, plus `meta.access: { expiresAt, csrfToken }`. The nonce/session metadata is not part of the immutable report snapshot. |
| `DELETE /shared-reports/{reportId}/session` | Require exact same origin, current matching session and its CSRF token. Revoke that session and expire its cookie after successful commit; return `204`. Missing/already-expired access clears the cookie without revealing report existence. No ability to revoke another viewer's session or the original share. |

If Authorization is present on GET, validate it and do not silently fall back to a cookie when it is invalid. Cookie-only requests must match the requested report; there is no cross-report access through a generic login. Invalid/expired/revoked/mismatched credentials continue to produce `404 REPORT_NOT_AVAILABLE` without distinguishing private existence. Malformed requests use existing validation errors; rate limits use 429.

Session exchange is excluded from the original POST idempotency-key requirement because its cookie secret is issued once and only its hash is persisted. A lost response is reconciled with a report read; if the cookie did not arrive, one controlled re-exchange while the original token is still in memory can create another short-lived session. Do not replay or store a plaintext Set-Cookie response. Prevent concurrent exchange submissions in the UI; do not claim exactly-once issuance.

Approved starter exchange limits: 10 per derived network identity per hour, 30 per share per hour, 1,000 globally per day, with no unlimited fallback. Existing 60/minute report-read limit also covers cookie reads. Same-origin close requests use the same per-network report allowance. These values are included in DEC-011 and still need runtime validation before implementation acceptance; material changes require approval.

## Cookie and CSRF design

Cookie: `__Secure-cm-report`; attributes `Secure; HttpOnly; SameSite=Strict`; omit Domain for host-only scope; set Path to `/api/v1/shared-reports/{reportId}` and Max-Age to the remaining server-enforced lifetime. Use a new cryptographically random 256-bit session secret, not the original link token. Browser cookies for different report paths can coexist. Reject ambiguous duplicate matching cookie values rather than guessing which to authorize.

Cookie Path reduces where the browser sends it, but is not an authorization boundary. Server-side session/report/share binding is mandatory. HttpOnly prevents ordinary JavaScript cookie reads, not malicious same-origin code from making authenticated requests. Secure flags do not compensate for XSS; escape content, exclude third-party scripts and enforce an appropriate content security policy. Browser behavior and host/path restrictions must be tested against the actual production origin. [MDN Set-Cookie](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie).

For cookie-authenticated deletion, use the returned session-bound CSRF nonce in a dedicated header plus exact-origin validation. Derive the nonce with a server-held secret and session identity; do not store the cookie secret in the nonce or expose it through JSON. GET is non-mutating and CORS is not enabled for other origins. The exchange uses explicit bearer possession and exact-origin validation, not a caller's pre-existing cookie authority. Reopening an original link generates fresh authority rather than accepting an attacker-chosen session ID.

The necessary first-party access cookie must be disclosed accurately in the privacy/cookie information before launch. Its legal classification and any jurisdiction-specific consent obligations need separate review; this design does not assert an exemption.

## Approved database amendment

Add `report_sessions` to the approved logical schema:

| Field | Rule |
| --- | --- |
| `id` | Opaque primary key from at least 16 random bytes |
| `pilot_id`, `report_id`, `share_id` | Required; composite foreign keys prove all three refer to the same report/share/pilot |
| `session_hash` | UNIQUE SHA-256 digest of the random session secret; never store plaintext |
| `created_at`, `expires_at` | UTC epoch milliseconds; immutable; expiry bounded as above |
| `revoked_at` | Nullable; one-way revocation |

Indexes: unique session hash; share ID for revocation/erasure; report ID for scoped cleanup; expiry for bounded retention jobs. No visitor account, email, raw IP, user-agent fingerprint, raw original token, or automatic activity tracking in this table. This is the approved 23rd logical application table; it does not alter the existing 22 business/operational tables except for necessary parent composite uniqueness if absent.

Each read joins the current session, parent share, and report; it checks both expiries, both revocation states and applicable erasure/deletion status in authoritative state. Parent-share revocation therefore denies sessions without relying on eventual background updates. An already-started/previously authorized response cannot be recalled; every subsequent read must enforce current access.

Delete expired/revoked session rows in the bounded daily cleanup, within 24 hours of becoming invalid. Privacy deletion removes them with the affected share/report; recovery revokes or removes every restored session before serving traffic. Backup/deletion-ledger requirements from the approved DB design continue to apply. No session row may keep an otherwise expired report or inquiry alive.

## Approved LLD changes

- Add `ReportSessionService.exchange/read/revoke` behind the approved request-validation, quotas, safe logging and guarded-write mechanisms. No reuse of the privileged operator session as a report credential.
- Generate the session secret only after validating the original share; commit its hash before returning the cookie. Revalidate parent-share status in the insert transaction so a concurrent revocation cannot issue usable authority.
- Every shared GET uses an explicit credential branch; cookie and bearer have the same customer-safe projection and no write privileges beyond closing the presented session.
- Client flow: shell → fragment exchange or existing-cookie read → verify refreshable access → report. Exchange success alone does not prove cookies worked; a subsequent authenticated read must succeed. Cookies blocked means an explanatory access error, not a secret-storage fallback.
- Return CSRF/access metadata only through authorized same-origin responses. Redact Cookie, Set-Cookie, Authorization and link fragments from all diagnostic paths.
- On Close report access, wait for successful server revocation before confirming. If uncertain, hide report content and show that closing access was not confirmed; reconcile safely. Cookie clearing cannot substitute for server revocation.
- Revalidate on page activation/back navigation and before fetching protected data. No confidential HTML caching, offline cache or service-worker report cache. Sibling tabs lose access on their next read; content already rendered is not guaranteed remotely erased.

## Acceptance tests required

1. Original link → exchange → cookie read → full refresh displays the same immutable report without login.
2. No original link token or session secret appears in database plaintext, response JSON, local/session storage, analytics, or logs.
3. Cookie permits only its report, not another report, pilot record, operator endpoint, approval, or share creation.
4. Session stops at 24 hours or parent-share expiry, whichever comes first; reads do not renew it. Reopening a valid original link creates new access without extending the share.
5. Revoking the share denies all child sessions on subsequent reads, including across server instances; cleanup lag does not grant access.
6. Close-access revokes the current session only; another report/session remains unaffected. Cross-origin/CSRF attempts fail. Duplicate cookie ambiguity is rejected.
7. Lost exchange response, blocked cookies, concurrent revocation, multi-report tabs, repeated exchange limits, browser back/forward, and script-injection attempts have defined safe outcomes.
8. Privacy erasure and backup restore cannot reactivate sessions or revive deleted reports.

These tests are planned, not executed. Corresponding API/DB/LLD version notes and decision-log entries now record this approval. Only the explicitly stated report-access portions of the base contracts are superseded.

## Alternative and boundary

Keeping memory-only bearer access avoids session storage but requires weakening/clarifying the refresh requirement so the customer reopens the original link after a reload. That alternative also needs explicit approval and is not selected here. Customer accounts would materially expand scope and are not necessary for this proposal.

AMEND-001 and UX v0.1 were explicitly approved together (DEC-010/011). The report-refresh design decision is resolved by the session approach; it still needs implementation and verification. The [implementation/verification plan](../implementation-plan.md) includes this change and is now active under DEC-012. Design approval alone never establishes provider readiness or completed implementation.
