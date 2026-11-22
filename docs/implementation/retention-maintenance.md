# Retention access checks and synthetic maintenance

Updated 2026-09-23. Implemented under DEC-012 against the approved database retention policy. M5 is **partially implemented**, not launch-ready. No existing or remote database was migrated, no customer data was deleted, and no production scheduler or maintenance endpoint was enabled.

## Access enforcement

- Operator lists and ordinary reads exclude expired inquiries/pilots and records covered by an authorized erasure obligation, including failed erasures. Failed physical deletion does not restore ordinary access.
- An inquiry's deadline includes its retained linked pilots. Expiring one pilot does not hide a contact still needed by another retained pilot.
- Closed-pilot core retention is one UTC calendar year, with leap-day clamping and millisecond precision. Unengaged drafts expire after 180 inactive days; active/agreed engagements are not silently deleted. Inactive draft/active pilots are separately identified for review after 90 days.
- Raw response text and citation payloads become unavailable 90 days after closure, independently of cleanup. Permitted observation assessments remain readable until core expiry. New raw-payload corrections beyond that deadline are rejected, including a commit-time guard.
- Observation output distinguishes `retained`, `expired_pending_purge`, and `purged`. A purge timestamp is reported only when persisted. A persisted purge marker suppresses payload output even if inconsistent data still contains it; this is not a complete restore safeguard.
- Pilot mutations recheck retention/erasure at their guarded write boundary. Evidence replay first checks the retained parent. These controls do not recall responses already delivered or cancel reads already authorized before an erasure.

The operator UI uses the server-provided availability state; expired text and citations are not serialized to it. No new browser persistence or client-side retention clock was introduced.

## Bounded maintenance service

`lib/server/maintenance.ts` exposes internal `planMaintenance` and `applyMaintenance` functions. There is deliberately no public route, production adapter, scheduler, or operational CLI. The context requires an explicitly isolated synthetic environment with traffic disabled; that assertion is a test guard, not a verified production identity boundary.

Plans contain at most 100 candidates (25 by default), minimal identifiers/boundaries, a generation timestamp, and a digest. Apply accepts plans no older than five minutes, re-queries the reviewed candidate set, rejects changed/tampered plans, and rechecks each candidate's eligibility inside an atomic batch. The digest detects modification; it is not a signature or grant of deletion authority.

Implemented cleanup categories:

| Category | Behavior |
| --- | --- |
| Raw evidence | Null response text, remove citations, persist purge marker, increment pilot version without extending its activity timestamp |
| Report sessions | Remove expired/revoked sessions and sessions whose parent share or closed-pilot retention has expired |
| Idempotency | Remove expired records without deleting an unexpired reserved lease |
| Rate buckets | Remove expired buckets |
| Public audits | Remove expired findings; the optional inquiry association becomes NULL |
| Unlinked activity | Remove expired non-inquiry activity with no pilot link; retain subject-linked history for scoped erasure |
| Consent wording | Remove retired, unreferenced wording after its calendar-year retention |

Pilot-core, inquiry-core, and stalled-pilot plans are **review-only**. Applying them is rejected with `ERASURE_REVIEW_REQUIRED`; routine cleanup cannot silently become customer erasure.

Progress commits per candidate. Deleted rows or purge markers are the durable resume cursor; an interrupted run must generate a fresh plan. Work stops starting additional candidates after a ten-second budget, but this does not cancel an in-flight database call or prove a hosted execution limit. Guard assertions are removed in the same transaction and do not create a perpetual cleanup-event loop.

## Verification

- Full local suite: **68 tests passed, zero failures**, on bundled Node v24.19.0 and disposable Miniflare D1 databases with all four migrations.
- Retention tests cover calendar boundaries, shared inquiries, read-time payload suppression, actual purge markers, stale/tampered plans, batch limits, non-isolated rejection, atomic rollback, interrupted/resumed cleanup, referenced consent, active retry leases, session parent revocation, authorized-erasure denial, and an erasure/write race. Foreign-key checks pass.
- Type checking and production build pass. The four migration files and dependencies are unchanged.
- The UI status text is type/build checked; this slice does not claim a new browser walkthrough or full accessibility verification. Earlier report browser evidence remains documented separately.
- Only test-owned disposable databases are removed by test cleanup. No real customer payload, backup, share, session, or inquiry was erased.

## Remaining M5 and launch work

Follow-up: [scoped erasure and recovery](scoped-erasure-recovery.md) now implements pilot/inquiry erasure and a separate-ledger logical-row restore rehearsal. The items below describe the broader acceptance requirements; provider integration and complete recovery release checks remain unfinished.

1. Implement separately scoped, authorized core/privacy erasure with explicit dependency traversal and shared-inquiry protection.
2. Persist minimal erasure obligations in an independently protected ledger before source deletion; verify interrupted recovery and failure handling.
3. Rehearse restoration with synthetic data: reconcile erasures, revoke restored shares/sessions, reconcile operator authorization and retry leases, and fail closed until integrity checks pass.
4. Add source-availability annotations to private report manifests without rewriting immutable customer projections.
5. Select and approve the actual maintenance identity, ledger storage/cost, backup controls, scheduler and monitoring. Verify hosted behavior before enabling any readiness flags.

These tests demonstrate local retention mechanics, not legal compliance, deployed deletion, backup erasure, or production recovery readiness.
