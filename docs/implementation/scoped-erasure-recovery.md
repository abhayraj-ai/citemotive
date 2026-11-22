# Scoped erasure and independent-ledger recovery rehearsal

Updated 2026-09-23. Local implementation under DEC-012 and the approved retention/recovery design. This adds internal service functions, not a live deletion route, scheduler, production maintenance identity, or provider backup integration.

## Scope and authority

`lib/server/erasure.ts` accepts only an explicit isolated-synthetic context with traffic disabled, a maintenance authority ID, and separate app/ledger database handles. These checks prevent accidental use by the current runtime wiring; caller-supplied labels do not prove physical storage isolation or grant production authorization. No application route imports this module.

The dry-run plan names one exact pilot or inquiry and a reason. It contains only opaque IDs, resource versions, generation time, and a digest, with at most 100 total targets. A pilot plan never implicitly erases its shared inquiry. An inquiry plan explicitly includes its linked pilots and rejects oversized scopes for separate review. Retention-expiry plans must pass the current retention deadline; a privacy-request plan represents separately verified authority, not automatic proof of a valid request.

Authorization checks the reviewed digest, five-minute plan age, current target set, and versions. Version fencing is transactional; concurrent normal inquiry/pilot edits or pilot creation invalidate the plan. No signature/identity assurance is claimed for the digest itself. A future production adapter must authenticate and authorize the maintenance operator independently of ordinary operator access.

## Denial before deletion

1. Commit minimal local authorized deletion obligations and version fences. Existing read/write guards immediately deny new ordinary access to those subjects.
2. Persist and read back each obligation in the separate ledger **before any source purge**.
3. If the ledger fails, retain local denial and return an explicit unavailable result. Physical records remain; do not claim deletion succeeded. Resume from persisted local obligation IDs once the ledger works.
4. Every physical step rechecks the ledger obligation. Conflicting identity/scope records are rejected rather than overwritten.

The ledger stores IDs, scope, reason code, authority, state and recovery dates—not contact text, model responses, snapshots or credentials. Tests provision its table separately in another database binding using the existing deletion-record table definition. No second hosted binding, resource, paid service or app migration was provisioned. The synthetic ledger is not pruned; a verified production backup window and ledger-retention process remain required. Its minimum recovery horizon is extended through at least 31 days after work resumes, without asserting that actual backups use a 30-day window.

## Physical erasure

Each call to `stepErasure` removes up to 100 rows (25 by default) from one dependency phase. It commits progress atomically and returns the phase/count. Existing foreign keys remain enabled. Pilot and improvement back-pointers are detached only under an authorized obligation; an active pilot is cancelled for erasure, not returned to normal delivery.

Pilot dependencies are traversed in this order:

`replay receipts → sessions → shares → report correction leaves → publication leaves → approval leaves → improvement revisions/containers → citations → observation correction leaves → outcome correction leaves → question items/revisions → agreements → activity → pilot`

Self-referencing correction histories are deleted leaf-first. Selected row IDs are bounded and scope predicates are repeated at mutation time. Missing acknowledgment after a committed batch is reported as uncertain; a new step resumes from persisted state without expanding the scope. Temporary assertion rows are removed within the same transaction.

Inquiry erasure waits until its linked pilots are physically gone, then removes inquiry replay receipts, note-history leaves, inquiry activity and the inquiry. Shared consent wording and independent audits are not automatically erased by a contact scope; they follow their separately approved policies. A pilot-only erasure preserves the shared inquiry and other pilots.

Completion is persisted only after the scoped dependency phases have no remaining candidates. Corrupt dependency cycles/FK failures stop the operation; they do not disable integrity protection. No automatic production retry or completion claim is made after an uncertain error.

## Isolated recovery procedure

The implemented pieces support this synthetic rehearsal:

1. Restore the application records into a separate, non-serving database. Do not roll the independent ledger back with it.
2. Call `replayErasureLedgerPage` through every page. Import all obligations, including those past a nominal recovery date; this code does not assume they are safe to discard. A ledger outage, conflicting obligation, or unsupported scope blocks recovery.
3. Call `invalidateRestoredAuthority` until it reports `authority_invalidated`. It deletes restored report sessions, revokes all restored shares with the explicit recovery actor, disables every restored operator while advancing its version, and fences reserved retry leases. It never re-enables an operator or traffic.
4. Reconcile historical child pilots under a matching independent whole-inquiry obligation, then resume pilot erasures before their parent inquiry erasures. Replayed obligations are reopened even if an old local record claimed completion, so restored source data is removed again.
5. Run retention cleanup and integrity/application checks; reconcile the operator allowlist against current authorization and verify the actual restore boundary. Only a separately approved runbook may release production traffic.

`authority_invalidated` is deliberately **not** a recovery certificate. The module does not own ingress, backup acquisition, restoration, encryption, operator reauthorization, readiness flags or deployment. There is no function here that enables service.

## Verification and limits

Original erasure-slice suite: **76 tests passed, zero failures**. The subsequent [recovery coordinator](recovery-coordinator.md) extends this rehearsal; its full suite has **87 passing tests**, with type checking and production build passing on bundled Node v24.19.0 and disposable Miniflare databases. No UI or hosted runtime behavior changed in these slices; no new browser certification is claimed. Existing migrations, dependency versions and readiness flags remain unchanged. Test cleanup removed only test-owned synthetic database directories; no real customer data or backups were deleted.

The test fixture has two fully populated pilots sharing one inquiry: agreements, 25 questions each, observations/citations and corrections, improvements/approvals/publications, outcomes, corrected snapshots, shares/sessions, replay receipts and note history. All content is explicitly synthetic.

Tests cover read-only plans, stale/tampered plans, scope races and transactional rollback, non-isolated rejection, retention eligibility, ledger outage with continued access denial, interrupted post-commit acknowledgment, bounded/resumed deletion, sibling/contact preservation, inquiry child ordering, and ledger conflicts.

The restore rehearsal copies synthetic rows captured before erasure into a separately migrated database, retains the independent ledger, imports its obligations in one-record pages, invalidates restored authority and repeats physical erasure. It verifies denied pilot reads, removed credentials/contacts, preserved independent obligations, and foreign-key integrity. This is a logical-row restoration test—not Cloudflare Time Travel, a file backup test, production encryption certification, or proof of the final hosting ingress.

The [local recovery coordinator](recovery-coordinator.md) now covers historical restored children, restartable sequencing, a second ledger pass and raw-evidence expiry/restore integration. Remaining work includes standalone report/audit scope handlers, production coordination, ledger-failure monitoring, and provider-specific backup/ledger isolation, retention and recovery acceptance. The ordinary website readiness flags remain disabled.
