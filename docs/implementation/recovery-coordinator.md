# Local recovery coordinator

Updated 2026-09-23. Implemented under DEC-012 and the approved retention/recovery design. This extends [scoped erasure](scoped-erasure-recovery.md); it does not change the deployment architecture or approve AMEND-002.

## Boundary

`lib/server/recovery.ts` provides `createRecoveryRun(context, limit)` with a bounded `step()` interface. It is internal and isolated-synthetic only: no application route, production command, scheduler, hosted resource or traffic-release operation imports it. Existing schema, migrations, dependencies and readiness flags are unchanged.

Every result contains `trafficReleaseAllowed: false`. `local_checks_passed` is a point-in-time observation, **not** permission to serve the restored database. The caller-supplied isolation labels and distinct database handles are accidental-use guards, not proof of physical separation or authenticated maintenance authority.

## Sequence

| Phase | Work and durable result |
| --- | --- |
| Import ledger | Read every independent obligation in bounded pages; reject identity conflicts and unsupported scopes; reopen local obligations so previously completed erasures run against restored data. |
| Invalidate authority | Remove report sessions, revoke shares, disable operators and fence reserved retry leases using the existing bounded preparation service. |
| Reconcile historical children | Find restored pilots covered by an independently recorded whole-inquiry erasure but absent from its original child list. Record matching child obligations before physical deletion. |
| Erase | Complete pilot obligations before inquiry obligations, using the existing dependency-ordered purge. |
| Retention cleanup | Reapply raw-evidence, session, retry-receipt, rate-bucket, audit, unlinked-activity and consent expiry policies. |
| Verify ledger | Perform a second full independent read, require each local obligation to be completed with the same immutable identity, and compare the full paged identity fingerprint. A change resets the run for fresh reconciliation. |
| Verify local state | Check foreign keys, absence of restored access authority, completed erasures without surviving source rows, and outstanding retention candidates. Return remaining external release gates. |

The batch limit is 1–100 candidates (default 25). Each work step performs one bounded phase; this is a candidate bound, not a certified database CPU, query-plan or execution-time budget. Foreign-key checks and eligibility queries still need provider-scale verification.

### Historical children

A whole-inquiry obligation covers its restored linked pilots; a pilot-only obligation does not authorize erasing a sibling or parent. Derived child IDs are deterministic from the parent obligation and child ID. They inherit the original reason, request time and authority. They do not invent a new privacy request.

The parent identity must match the independent ledger. A guarded local transaction reopens the parent, fences the child's version and writes the child's denial obligation. The independent child obligation is persisted/read back next. Only the existing `stepErasure` service can physically purge it, after another ledger check. An interrupted ledger write leaves local denial in place and source records intact. A subsequent run can persist the pending obligation and resume.

### Restart and change handling

Progress is durable in deletion records, erased rows and retention markers. In-memory cursors are disposable: create a fresh coordinator after interruption to replay the ledger and reconstruct work. A busy guard prevents overlapping calls on the same coordinator object; it is **not** a global lock across processes or separate coordinator instances.

The second full ledger pass detects obligations inserted behind the first pass's cursor. Identity fingerprints exclude mutable progress and recovery dates. They are comparison aids, not signed ledger attestations. After a successful local check, another call performs ledger verification again rather than returning cached success.

A fresh ledger read precedes each post-import step. A known outage stops further work. Reads and mutations across two databases are not atomic: changes after the final read remain possible. Production recovery therefore still requires a verified quiescence/snapshot boundary, an exclusive maintenance procedure and controlled ingress. A conflicting local record, unsupported scope or integrity failure must be investigated while the restore stays isolated, not bypassed by changing flags.

Core inquiry/pilot retention expiry returns `review_required`; it does not silently authorize core erasure. Use a fresh exact-scope review and the independent-ledger erasure workflow. No branch enables operators or traffic.

## Verification

Executed on 2026-09-23 with bundled Node v24.19.0, disposable Miniflare databases and compatibility date 2026-05-01:

- `node --experimental-strip-types --test tests/erasure.test.mjs`: 11 tests passed, zero failures.
- `node --experimental-strip-types --test tests/*.test.mjs`: 87 tests passed, zero failures/skips.
- `npx tsc --noEmit`: passed.
- `npm run build`: passed; 17 routes emitted. The existing framework route-classification warning remains, without a static-rendering claim.

The extended logical-row restore rehearsal verifies:

- Restored credentials are invalidated and erased pilot reads are denied.
- An older linked pilot absent from the original inquiry erasure is reconciled under the original authority; deriving its obligation alone does not purge its source.
- Recreating the coordinator after child reconciliation safely resumes to completed local checks.
- A ledger insertion behind the import cursor is detected; a fresh pass reconciles it.
- Changing operator authority after a prior successful check invalidates that result.
- Ledger outages prevent the next authority-cleanup step; unsupported report scopes, shared database handles, serving contexts and invalid limits are rejected.
- For an unrelated restored synthetic customer, 91-day-old raw responses/citations are physically purged while six observation metadata rows, four snapshots and two pilots survive within retention. At 366 days, core expiry requests review and preserves those records pending scoped authorization.
- Foreign-key integrity remains intact; every coordinator result keeps traffic release disallowed.

This is not a provider backup restoration, production network-isolation test, globally consistent ledger snapshot, performance certification or new browser acceptance run. Test cleanup removed only test-owned temporary synthetic databases. No customer records, real backups, remote resources or existing development databases were deleted.

## Remaining release gates

1. Verify actual provider backup acquisition/restore access, storage separation, encryption, ledger retention and the exact writes lost at the recovery point.
2. Add standalone report/audit scope handlers before accepting a ledger containing those scopes.
3. Establish and verify the production maintenance identity, exclusive recovery boundary, outage monitoring and operational runbook.
4. Reconcile current operator authorization, then test ingress/readiness, restored-link denial, retained application workflows and expiry on the actual host.
5. Obtain explicit approval for the specific destructive production restore and for traffic release. Neither is granted by this local rehearsal.
