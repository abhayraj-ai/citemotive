# Product-executed campaign: corrected acceptance

2026-09-24. Governing requirement: DEC-018. This is a delivery specification, not a claim that the described integration exists or has been verified with a provider.

## User outcome

The founder supplies a product and an authorized distribution account to Citemotive. The application saves the campaign, prepares reviewable assets, executes approved publication through its backend, and retrieves the resulting post and dated performance observations. The development assistant builds/tests the software; it must not substitute direct browser operation for the application's execution.

## What exists today

- A temporary template-based campaign workpad and exports, without durable campaigns, Instagram account connection or publication.
- One real Voice Concierge Instagram post made directly by the assistant outside the application, with manually read initial insights.
- An external-experiment record, not a product capability demonstration.

## Implementation boundaries

HLD: authenticated campaign workspace → durable campaign and reviewed asset revision → account-scoped distribution connector → persisted provider receipt → provider metric collection → report. External manual records remain a separate provenance category.

API design requirements: campaign/revision CRUD; account connection and disconnect; review of the exact revision; publish with an idempotency key; read execution status and receipt; request/read bounded metric refresh. Enforce organization membership and connected-account ownership at every operation. Resolve concrete routes and provider contracts during implementation, not by inventing a fake success endpoint.

DB design requirements: organizations/memberships, connected-account identity and credential reference, campaigns, immutable asset revisions, review records, publication attempts/provider identifiers, metric observations and audit events. Never store secrets in frontend state, source code or logs. Publication and analytics provenance must distinguish external manual imports from application connector activity. Preserve unknown metric values as null.

LLD requirements: transactional publish admission bound to reviewed revision and account; persisted checkpoints before dispatch; retry/reconciliation for uncertain responses without duplicate posts; bounded provider requests, errors and reconnect states; disconnect/cancellation checks; no browser-login reuse as a production credential. Explicitly test concurrent requests, expired access, revoked access, provider failures and unavailable insights.

UX: connected-account identity is visible before publishing. A campaign can be saved and reopened, reviewed, launched, and inspected for status. Show honest pending/failed/uncertain states rather than manufactured progress. Reports expose source, retrieval time and unavailable values. No LinkedIn connection or publication in this founder campaign.

## Acceptance checks

1. A campaign created in Citemotive survives reload and respects authenticated organization isolation.
2. Account connection is explicit and verified; it identifies @todolucknow before any live action. Provider eligibility, app setup, permissions and deployment prerequisites are inspected and documented before implementation is labelled ready.
3. Editing reviewed content invalidates the prior review. Only the intended reviewed revision can be launched.
4. A user action in Citemotive causes its backend connector to publish, with durable request/attempt provenance. Pasting an existing post URL or direct browser publishing is not a passing test.
5. Citemotive retrieves the native post ID, permalink and published state from the provider and shows that receipt on the campaign.
6. Citemotive retrieves and stores available metrics with observation times; unavailable metrics stay unavailable. No manual transcription may be labelled API-collected.
7. Recovering from a lost response does not blindly create a duplicate. Failure, revocation and disconnect tests pass.
8. A real end-to-end product execution is verified separately from mocked connector tests. This manual Voice Concierge post cannot be retroactively used to pass it.

## Live activation and limits

Implementation may proceed under existing auto-approval. Inspect supported official integration options and deployment/access prerequisites; do not claim these are already configured. Ask only for genuinely missing owner-side setup or account grants when encountered, never for credentials in chat. No paid service activation, LinkedIn use, paid boosts, Facebook cross-post, DMs or profile edits are inferred. CAD 50/month is an infrastructure planning ceiling, not an advertising budget. Preserve the existing post; do not duplicate it just to obtain a new receipt.

Status: **not implemented or accepted**. A live external post establishes publication, not a functioning Citemotive publishing product or measurable marketing impact.

## Correction verification

The local homepage, capability card and experiment page now explicitly label this as external manual execution. Evidence records carry `executionMode: external_manual`, `executedByCitemotive: false` and `satisfiesProductDemo: false`. Two focused evidence tests, TypeScript checking and the production build passed. The local `/demo/campaign` browser page visibly states “Citemotive did not publish it” and “The product demo is still to be built.” These checks verify the disclosure correction only, not any publishing integration. No additional external post, deletion or hosted deployment was performed for this correction.
