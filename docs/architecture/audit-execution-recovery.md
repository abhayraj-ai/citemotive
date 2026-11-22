# Local application execution recovery

2026-09-23. Internal implementation detail under DEC-012/DEC-013, within the existing application/D1 model and local-only AMEND-002 prototype. No new table, column, public endpoint or hosted activation. Public audit creation remains disabled until complete integration and acceptance.

## Durable checkpoint

Use the existing audit reservation's `response_json` only while its state is not completed for a strict, versioned **private checkpoint**, never a public response. Completed reservations retain the approved immutable public receipt format. Shared reservation takeover already preserves `response_json`; the audit-specific coordinator must validate it after obtaining a new fencing generation. Other endpoints do not interpret this checkpoint.

The checkpoint includes a generated future audit ID, the prepared signed-attempt inputs (origin, request ID, nonce, issue/expiry times), a phase and, only after successful validation, the bounded collector result. No signing key, signature, source body, contact or network identifier is stored. `resource_type/id` identify the planned audit so later scoped erasure can find its checkpoint. Existing 24-hour reservation expiry and cleanup apply; the identity is never extended on retry.

| Phase | Recovery behavior |
| --- | --- |
| `prepared` | Identity is persisted but dispatch has not been claimed; may claim and send the same unexpired identity once |
| `dispatched` | A durable marker was acknowledged before the call; absence of a result is uncertain, never automatic re-dispatch |
| `result` | A strict correlated result is saved; reuse it to finalize the report without network work |
| `refused` | Client proved this call was not dispatched or service admission did not start; expose that outcome without generating a replacement identity |

Each transition is a conditional update guarded by scope, reservation ID, fencing generation, reserved state, lease/retention deadlines, the previous exact checkpoint and the planned resource ID. Reads and subsequent phase changes reject an authorized audit-deletion obligation. A lost write acknowledgment does not imply rollback. In particular, a dispatched marker whose acknowledgment is lost causes no send by that caller; recovery remains conservatively uncertain. A result checkpoint whose acknowledgment is lost can be recovered by the next owner. A process death after dispatch but before checkpointing may lose the result permanently; there is no claim of exactly-once response delivery.

No transaction is held during network execution. The client performs only one dispatch; all successful service work consumes its own admission allowance. Caller aborts, invalid results and transport errors leave the dispatched marker intact unless the client proves no dispatch/admission. A new user-authorized audit is a separate request subject to app/service quotas, not a hidden recovery action.

## Boundary and required verification

The coordinator is local-only and invoked only after the existing public validation, quota and reservation layers. It does not replace those layers, publish an endpoint, finalize reports, extend a lease, or release a reservation on its own. It validates checkpoints on every read, including result identity, origin and observation timestamps. Invalid or foreign state fails closed.

Required local tests: persistence before dispatch; result reuse; HTTP signing/service replay behavior; concurrent claim; stale generation; lost acknowledgments at prepare/dispatch/result; result-write failure; cancellation; known refusal; malformed/contradictory stored result; restart recovery; and expiry. Follow-up integration must atomically commit report/event/public receipt, preserve actual per-resource evidence and obey erasure/expiry, then verify the browser journey. Production restore must reconcile the application checkpoint with the separate service admission ledger before traffic resumes; existing generic lease release is not enough to certify restored execution safety.

## Implemented and verified

`lib/server/audit-execution-recovery.ts` implements the local-only checkpoint coordinator. `tests/audit-execution-recovery.test.mjs` contributes twelve tests including the parent suite, using disposable Miniflare D1, the real localhost HTTP adapter and signed client, and synthetic collector results. Tests cover the checkpoint transitions and failures above, plus refusal of production configuration, expiry of a prepared identity, deletion before dispatch and deletion racing result persistence. They assert actual execution counts and inspect persisted phases/identities rather than inferring safety from error responses alone. Database-runtime restart preserves both a recoverable result and an uncertain dispatch.

Full regression: **179 tests passed, zero failures/skips** with bundled Node v24.19.0. `npx tsc --noEmit` and `npm run build` pass. There are no schema/migration/dependency changes and no active route imports the coordinator. The existing synthetic creation handler and public POST-unavailable behavior are unchanged. No browser verification is claimed for this service-only slice.

The subsequent [collected-creation milestone](../implementation/collected-audit-creation.md) connects this coordinator to local creation, carries its stable ID and exact checkpoint into the atomic report/event/receipt commit, and stores/projects per-resource evidence. It verifies failed final commits, lost acknowledgments and actual controlled collection through inquiry association. The 179-test result above is historical. The browser creation demonstration, hosted execution, real customer results and the overall company/product goal remain incomplete.
