# Machine-readable API contract

Updated 2026-09-23 (America/Toronto). Implemented under DEC-012. This documentation/test slice changes no application route, database schema, dependency, production flag or deployment.

## Files and scope

- [OpenAPI JSON](../architecture/openapi.json) is the importable contract for the current local services, using the [OpenAPI 3.1 specification](https://spec.openapis.org/oas/v3.1.0.html).
- [Editable source](../architecture/openapi-source.mjs) builds the document deterministically. Run `node docs/architecture/openapi-source.mjs` from the app checkout to print it; update the checked-in JSON alongside source changes. Tests reject stale generated JSON.
- [Approved API design](../architecture/api-design.md) and [AMEND-001](../architecture/report-access-amendment.md) remain the design/approval record. The JSON records implementation, not an amendment granting deployment or new capabilities.

The document now covers 29 method/path operations: the live-audit unavailable stub, saved public audit retrieval, inquiry creation, operator lifecycle and evidence, immutable reports/shares, and confidential report reads/session exchange/close. The [saved-audit follow-up](saved-public-audits.md) adds the implemented GET projection; successful live-audit creation remains explicitly listed under `x-planned-not-implemented`. Legacy exploratory endpoints are excluded.

The only server is the relative `/api/v1` base. No production hostname, email, credential, real customer or commercial arrangement appears in examples. The file is a repository artifact, not a newly exposed public route.

## Boundaries represented

Request schemas specify fields, required/optional/null distinctions, write-property allowlists, basic formats, length/count bounds and action variants. Response schemas distinguish receipts, private records, private source availability and the field-by-field customer projection. List cursors/filters, ETags, the mutually exclusive question-set preconditions, error envelopes and no-store responses are documented.

Cross-field refinements, normalization, UTF-8 byte limits, safe website syntax, current time, consent publication, ownership/relationships, retention, lifecycle rules, concurrent mutations and rate limits still require the server. JSON Schema acceptance alone is not permission to perform a write. Input descriptions explicitly identify these checks; property-shape parity tests do not claim to prove every refinement equivalent.

Normal create requests document the 24-hour idempotency contract. Share issuance and report-session exchange explicitly have no idempotency/automatic retry; their different lost-response reconciliation steps remain visible. Report cookie lifetime/path/flags, CSRF and bearer-over-cookie precedence are represented. Closing missing/expired session authority only clears the cookie; it is not a successful authenticated report read.

Operator security schemes describe the **existing service ingress**, not client-supplied API keys. The two identity headers must come from a verified dispatcher and an active allowlist entry is separately required. They are marked `x-trusted-ingress-only`; clients must not populate them. Provider session transport, header sanitization and direct-origin bypass prevention remain unverified. The contract cannot make the disabled production adapter safe.

The current inquiry-note and agreement projections contain snake_case metadata and epoch-millisecond nested timestamps. These are documented exactly as implemented rather than falsely promising uniformly camelCase/ISO fields. A future normalization would require a coordinated implementation/contract change. Main resource timestamps use ISO strings. Optional citation labels are omitted on input but explicitly returned as null when absent from persisted evidence.

## Verification

- **84 tests passed, zero failures** for the original contract-only slice. The [saved-audit follow-up](saved-public-audits.md) records the current 93-test suite and adds exercised public-read response validation.
- Existing inquiry, operator, delivery-evidence and report/access tests now validate their exercised response envelopes against the contract. Successful request bodies in the wrappers are checked too. Status 204 is checked as bodyless; successful statuses cannot silently fall through to a generic error schema. All sampled responses must be no-store.
- Dedicated tests verify generated JSON freshness, local reference resolution, unique operation IDs, exact path parameters, approved inventory plus session amendment, operator protection, create-retry exceptions, and nested runtime request property/required-field parity. Public retrieval is now included in that inventory.
- A real service round trip verifies that a citation without a label returns `label: null`; request and read schemas intentionally differ there.
- The document passed the official [OpenAPI 3.1 structural schema](https://spec.openapis.org/oas/3.1/schema/2025-09-15) using Python jsonschema 4.23.0. An initial Ajv structural-validation attempt mishandled that schema's dynamic references; the independent validator passed. Local data-shape checks use the already installed Ajv 8.20.0 and ajv-formats, with no dependency/lockfile change.
- Type checking passed. No app source changed, and no new visual/browser/build result is claimed for this documentation-only slice.

These tests cover exercised service responses and contract structure, not every possible error, header, input refinement, race, consumer generator or deployed provider. The official structural check requires downloading only the public schema; no project/customer data is uploaded. Routine tests run locally without that download.

## Remaining end-to-end work

The [local audit-creation rehearsal](audit-creation-rehearsal.md) now tests persistence/retry with a synthetic scanner, but the real POST adapter still returns only 503; no 201 is advertised here. Live connection safety and production wiring, hosted identity/ingress, production recovery coordination, broader browser/accessibility acceptance and unresolved launch/business inputs still prevent production readiness. A valid API contract is not proof of increased customer reach or a completed company.
