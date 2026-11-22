# Confidential report links and refreshable sessions

Updated 2026-09-23. Implemented under DEC-012, following API v0.1 plus AMEND-001. Local synthetic verification only; no real customer link, live readiness flag, hosted deployment or production migration was created.

## Delivered behavior

- Operators review the exact customer projection, including free text, and submit its version and digest to issue a seven-day link. The 256-bit token is returned once, is not replayed, and only its SHA-256 hash persists.
- Operator share lists contain bounded, cursor-scoped metadata, never credentials or their hashes. Repeat-safe revocation preserves the original revocation timestamp/operator and records an activity event. Same-pilot/report relationships and current operator authorization are checked at the guarded write boundary.
- A lost issuance acknowledgment is explicitly uncertain, not automatically retryable: inspect metadata, revoke uncertain links, then deliberately issue another. A forced post-commit acknowledgment failure is covered by tests.
- `/reports/{reportId}` renders a non-confidential server shell. First-party client code removes the fragment before exchange, keeps the original token only transiently in memory, and discards it after establishing access. Same-tab fragment reopening is handled explicitly.
- `POST /api/v1/shared-reports/{reportId}/session` exchanges bearer possession and an exact-origin empty JSON request for an independent 256-bit session. Only the session hash persists. The response body contains expiry and a derived CSRF nonce, not the cookie secret.
- Cookie: `__Secure-cm-report`, Secure, HttpOnly, SameSite=Strict, host-only, path `/api/v1/shared-reports/{reportId}`. No Domain attribute. Lifetime ends at the earliest of 24 hours, share expiry, or the pilot's twelve-calendar-month retention boundary. Reads never renew it.
- `GET /api/v1/shared-reports/{reportId}` returns only the immutable customer projection. Cookie reads add separately identified access metadata. An explicitly supplied invalid Authorization header never falls back to a cookie. Duplicate matching cookies and cross-report credentials fail closed.
- Each read joins the current session/share/report/pilot and checks revocation, expiry and authorized erasure. Session insertion conditionally rechecks parent-share and erasure state in the same SQL statement. Revocation does not depend on asynchronous session cleanup.
- `DELETE /api/v1/shared-reports/{reportId}/session` requires exact origin and a session-bound CSRF nonce for valid access. It closes only that session and clears its scoped cookie after acknowledged persistence. Missing/expired access clears the cookie without revealing existence. The client hides content while close is pending and does not claim success after an uncertain result.
- Customer activation/back-restoration triggers a fresh read; page hiding removes rendered report content. The client also hides content at the server-issued expiry. A shared browser can retain access for up to 24 hours, which the page discloses.

Closing access or revoking a link cannot recall a copy already viewed/saved. This is bearer authority, not recipient identity verification, customer approval, outreach, or evidence of a commercial engagement.

## Limits, headers and runtime gates

Exchange limits are 10/network/hour, 30/share/hour and 1,000 globally/day; report reads and close requests share 60/network/minute. Atomic bounded counters persist keyed, window-specific digests, not raw network identity or credentials. Rejected attempts may conservatively consume earlier quota checks; there is no unlimited fallback. Public JSON remains bounded to 16 KiB. No CORS permission is granted to another origin.

The production adapter requires `CM_REPORT_ACCESS_READY=verified` as well as the existing verified ingress, configured origin/secret and DB. It uses `withSession("first-primary")`. Operator issuance separately requires report-access readiness; list/revoke remains available to authorized operators so disabling issuance never prevents withdrawal of an old link. Tests inject readiness only in their disposable harness. No live flags were set.

`proxy.ts` adds no-store, no-referrer, noindex/nofollow, nosniff and frame denial to report pages/APIs. Its per-request script nonce is propagated to the installed Vinext renderer through request CSP. The CSP excludes external script/connect origins, object embedding, base changes and form submission; inline style support remains for existing UI primitives. There is no analytics, third-party script, service worker, localStorage or sessionStorage on the report surface. Application error responses never serialize thrown database errors or credentials; production infrastructure log redaction still needs verification.

The existing four migration files are unchanged. The share/session tables from migration 0003 are now used by services; expired-row cleanup, independent erasure ledger and restore handling are not thereby implemented.

## Verification evidence

- Full automated suite: **59 tests passed, zero failures**, using bundled Node v24.19.0 and disposable Miniflare D1.
- Added service coverage: exact-digest review, issuance gate, operator/CSRF and nested-ID boundaries, hash-only persistence, seven-day expiry, bounded metadata, bearer projection, cookie attributes, independent session secrets, explicit-Authorization precedence, duplicate cookies, cross-origin denial, session-close isolation/retry, share revocation, revocation during insertion, lost issuance acknowledgment, network/share/global limits, fixed session expiry, share-expiry clamping, retention clamping, erasure and FK integrity.
- Type checking and production build pass, including the shared API and dynamic report shell. No deployment or existing-database migration occurred.
- Browser harness: reviewed the actual report UI, issued a synthetic link, navigated to the actual customer component, observed fragment removal, rendered the saved snapshot, and verified full refresh without the original token. Document cookies exposed no HttpOnly credential; local/session storage were empty.
- Closing access hid the report and a full refresh remained unavailable. Reopening the same report via a new same-tab fragment was verified after fixing that path. Revocation was then tested through the real service and a simulated persisted-page activation event; this is not a full cross-browser BFCache certification.
- Screenshots of the operator workspace, customer report, pre-launch shell and 390px report were inspected. The 390px report had no page-level horizontal overflow. No framework error overlay was observed. Broad keyboard/screen-reader/cross-browser coverage remains outstanding.
- The real preview on port 5173 returned the report security headers and rendered the non-confidential unavailable state with no third-party scripts. Its live API remains disabled. The happy-path test used the explicitly isolated loopback fixture on port 4179, not the production identity/ingress adapter. Chromium loopback Secure-cookie behavior is not proof of the eventual production hostname behavior.
- A fresh harness restart loaded the final issuance-readiness gate. The actual operator controls issued a link, retained its one-time display after refreshing pilot metadata, then hid and revoked it; the active-link count changed from one to zero. Browser sessions were closed and the disposable harness exited cleanly, removing its synthetic database. The main preview remains available.
- All 20 repository Markdown documents passed relative-link validation. Sites/Next/React guidance kept runtime bindings out of the client bundle, reused installed controls, limited client data to the reviewed projection, and retained the server-side authorization boundary; it did not authorize publication.

## Remaining acceptance and launch work

1. Verify actual hosted origin/identity/ingress, primary-read guarantees, log/header redaction, CSP and Secure-cookie behavior. Do not set readiness flags based only on local tests.
2. Complete adversarial browser coverage: genuinely blocked cookies, lost exchange/close responses, multi-report tabs, real back/forward restoration, tab races, script-injection payloads and accessibility. Service-level tests do not establish those browser outcomes.
3. [Bounded synthetic session cleanup and retention access checks](retention-maintenance.md) are implemented. [Scoped pilot/inquiry erasure and an independent-ledger logical restore rehearsal](scoped-erasure-recovery.md) now pass locally; standalone scopes, full recovery coordination and provider integration remain. Restored credentials must never regain authority.
4. [Private source availability](report-source-availability.md) is implemented and tested locally. Complete historical selectors, draft reconciliation and machine-readable OpenAPI.
5. Finalize privacy/legal operator and contact details, operational cost/deployment approval, sales sender/recipients and commercial arrangements before accepting real customers or sending outreach.

The fictional demo remains a calculation/technical demonstration, not proof of improved buyer reach. The end-to-end product/company goal and two-paying-pilots validation target remain incomplete.
