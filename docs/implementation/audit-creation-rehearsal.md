# Local audit creation and retry rehearsal

Updated 2026-09-23 (America/Toronto). Local implementation under DEC-012 and the approved API/LLD creation lifecycle. This is application orchestration with deterministic fixtures, **not** the AMEND-002 network service, its HTTP protocol, or live transport implementation. The separate local transport prototype is now approved under DEC-013; see its [foundation evidence](audit-transport-foundation.md).

This document records the historical synthetic-only milestone. The subsequent [collected-creation integration](collected-audit-creation.md) adds a separate local signed-service mode with durable execution checkpoints and per-resource evidence. Its no-rescan recovery differs deliberately from the synthetic scanner retry below. Public audit POST remains disabled.

## Boundary and state

`lib/server/audit-creation.ts` provides `handleAuditCreation` for an explicit `isolated-synthetic` context and a `synthetic-fixtures` scanner. No application route imports it. `POST /api/v1/audits` still always returns 503. No production adapter, readiness switch, service, socket transport, migration or deployment was added.

The scanner is a local injected function returning bounded JSON check IDs/statuses. It is not a remote endpoint. Tests call the existing deterministic analyzer with fictional source fixtures; no website, DNS service or AI model is contacted. All created records use `synthetic-technical-v1` and carry an unavoidable synthetic-results limitation.

Context labels are guards against accidental wiring, not proof that an arbitrary supplied function cannot perform network I/O. Production integration still requires the separately approved and verified transport/runtime path.

## Implemented lifecycle

1. Validate POST, same origin, a bounded 16 KiB JSON body, the exact `websiteUrl` input and a high-entropy idempotency key. Reuse the strict homepage syntax rule; syntax is not connection-safety proof.
2. Consume the approved starter allowances: 5/network/hour, 2/destination-origin/hour and 100 globally/day. Counters use keyed, window-specific digests. Replays consume allowances too; an uncertain retry can require waiting for an allowance to reset.
3. Atomically reserve the existing 24-hour idempotency record before scanner work. Concurrent duplicates receive in-progress, changed bodies conflict and a replaced lease fences the old writer.
4. Run the injected scanner with an abort signal, timer and monotonic deadline, at most 20 seconds. Check elapsed time before and after output parsing. A test may shorten, but not increase, that deadline.
5. Validate a maximum 64 KiB UTF-8 scanner JSON string, known unique check IDs and allowed statuses. Reject unknown properties, malformed/duplicate results and a result with no useful non-unknown check. Fill omitted checks as unknown and mark the report partial.
6. Build allowlisted stored findings and the same public projection used by saved reads. Do not store fixture HTML, arbitrary scanner text, contact data or credentials. Preserve 90-day audit expiry.
7. Commit the audit, one safe creation event and completed retry receipt together under the current lease. Temporary transaction assertions are removed inside the batch. No success is returned before persistence succeeds.
8. On an uncertain acknowledgement, preserve a completed receipt. Replaying that key returns the original receipt without another scanner call, but first rechecks that the audit still exists and is not expired or subject to erasure. A failure before commit leaves a retryable lease and no orphan audit; retry can perform another bounded scanner attempt.

Sites storage guidance shaped the prepared-statement/atomic-batch implementation and reuse of existing tables. No schema, migration, dependency or hosted binding changed. The generic reservation expiry message now says “request” rather than “inquiry” because the helper serves multiple workflows.

## What the deadline does not prove

The timer requests cooperative cancellation and bounds how long the handler waits for an asynchronous scanner. It cannot preempt a synchronous event-loop stall or force an arbitrary injected function to release resources. The fixture tests do not establish per-resource network timeouts, TLS/DNS enforcement, decoded-byte limits, bounded decompression, socket cleanup, production parser safety or the host's database/request deadline. Those remain transport/provider acceptance work; a timer alone is not a safe-fetch guarantee.

## Verification evidence

The dedicated disposable-D1 tests cover:

- Normalized input, computed eleven-check fixture results, the 90-day deadline, a fresh saved read and exact replay without a second scan.
- Concurrent duplicates and changed-body conflicts without duplicate scanner work.
- Invalid homepage syntax, unknown fields, bad keys/origins, non-synthetic contexts and attempts to raise the deadline.
- Lost acknowledgement after commit, a replacement lease rejecting the old transaction, and database failure before commit followed by a successful same-key retry.
- Cooperative cancellation, elapsed monotonic deadline, malformed/oversized output, unsupported or duplicate checks and no-useful-evidence refusal.
- Partial results preserving unknowns, denied replay after an erasure obligation, and saved results surviving a complete local database-runtime restart.
- Network/origin/global quotas, no raw network identity in counters and intact foreign keys.

The final command `node --experimental-strip-types --test tests/*.test.mjs` completed with **104 passing tests, zero failures/skips**, on bundled Node v24.19.0 and disposable Miniflare databases. The audit-creation file contributes 11 tests including its parent test. `npx tsc --noEmit` and `npm run build` pass; the application build emits 19 routes. No UI changed and no new browser verification is claimed for this service-only slice. All temporary database contents are synthetic and test-owned; no customer or existing development database was altered. See the [implementation evidence register](baseline.md) for the overall capability status.

## Next gates

Connect the local creation service to the controlled demo workflow, then verify creation → saved read → inquiry under interruption/retry. This is not a replacement for live audits. Before production: implement and validate the locally approved AMEND-002 transport, obtain its hosted/protocol approvals, preserve richer public fetch provenance, verify ingress/quotas/retention/recovery, implement the production adapter and complete launch approvals. The externally visible POST contract remains the unavailable stub until that wiring is real and verified.
