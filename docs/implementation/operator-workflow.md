# Operator setup and pilot lifecycle evidence

Updated 2026-09-23. Implementation slice under DEC-012, not a production-readiness declaration.

## Implemented

- Five new logical tables: inquiry notes, pilots, pilot agreements, question-set revisions, and question items. Together with the first inquiry slice, 12 of the approved 23 application tables now have migration source. The three legacy exploratory tables are preserved separately.
- Generated and reviewed `drizzle/0001_jazzy_wallflower.sql`; no earlier migration was edited. Both migrations were applied in order only to an isolated synthetic Miniflare D1 test database.
- Same-pilot composite foreign keys bind current agreement/question-set pointers to the correct pilot. Question position is unique within a set, questions are bounded to positions 1–25, revisions are immutable through application operations, and note corrections have a same-inquiry relationship.
- `/operator` server-side access gate and workspace source: inquiry review/qualification, notes, draft pilot creation, external agreement recording, question revisions, activation, closure confirmation, and history.
- Versioned operator handler implements the endpoints below. No route grants an operator role or bootstraps the allowlist.

| Endpoint | Implemented behavior |
| --- | --- |
| `GET /operator/me` | Active identity/allowlist check, current capabilities, CSRF token |
| `GET /operator/inquiries` | Bounded status-filtered summaries and stable time/ID cursor |
| `GET /operator/inquiries/{id}` | Private inquiry details and up to 50 recent notes |
| `PATCH /operator/inquiries/{id}` | ETag-guarded qualification/status and append-only note |
| `POST /operator/pilots` | Atomic draft creation, inquiry conversion and private idempotent receipt |
| `GET /operator/pilots` | Bounded status-filtered pilot list |
| `GET /operator/pilots/{id}` | Current pilot, agreement reference and ETag |
| `PATCH /operator/pilots/{id}` | Draft scope/agreement and allowed lifecycle transitions |
| `PUT /operator/pilots/{id}/question-set` | Complete immutable revision, aggregate count check, fresh pointer and version |
| `GET /operator/pilots/{id}/question-sets` | Cursor-paginated revisions with questions and current question-set ETag |

Paths are relative to `/api/v1`. Subsequent slices add [delivery evidence](delivery-evidence.md) and [immutable report snapshots](report-snapshots.md); confidential sharing/session endpoints remain absent. The inquiry detail's recent-note limit is explicit; complete older-note pagination/correction UI still needs implementation before the full history requirement is complete.

## Physical contract refinements

- Mutable inquiry/pilot ETags use `"vN"`; question-set ETags use `"qN"`. Initial question creation requires `If-None-Match: *`; later writes require the current `If-Match`. Scope changes in a draft invalidate current agreement/question pointers and advance the question-set lock version without deleting history.
- Changed question text requires a new stable question ID. The API rejects reuse with changed wording; the UI generates a new ID for edited wording. This conservative rule protects historical meaning. Other collection metadata still needs explicit comparability handling in reports.
- Activation checks an agreement plus exactly 25 agreed questions inside the write batch, not only a UI checkbox. Drafts may contain 1–25 questions. An active pilot cannot replace them with an unagreed set.
- Terminal pilots reject normal edits. Closing records the server timestamp; the UI requires confirmation. Closure does not perform payment, email or report sharing.
- Every mutation checks the operator's current active/version state in its guarded root SQL. A failed guard rolls back root, dependent records, history and receipt. This also fences revoked operators and competing changes after a successful preflight read.
- Public and private retry reservations share the same tested lease algorithm, with endpoint/operator scope for private creates. A revoked operator cannot retrieve an earlier private replay.
- The operator adapter requests D1 `first-primary` sessions. This API works in the installed local runtime; production replication/revocation behavior has not been tested.
- CSRF tokens are HMAC-bound to origin, verified identity, operator ID/version and hourly epoch (current/previous epoch accepted), alongside exact-origin checks. They do not create authentication. The dispatch-owned sign-in session remains the authentication source.

## Verification

Using bundled Node v24.19.0:

`node --experimental-strip-types --test tests/*.test.mjs`

**27 tests passed**, zero failures. Tests include anonymous/unlisted denial for every new endpoint; missing CSRF and cross-origin denial; stale inquiry notes; idempotent pilot creation and revoked replay denial; 24/26-question rejection and 25-question activation; required initial preconditions; immutable history and changed-ID enforcement; concurrent revisions; cross-pilot foreign-key rejection; scoped cursors; closed-pilot restrictions; revocation after preflight; scope-change invalidation; D1 primary-session read and quota enforcement. The test fixture is explicitly synthetic and does not represent a customer, genuine approval, or payment.

`npx tsc --noEmit` and `npm run build` passed with the operator route. Browser review of `/operator` confirmed the setup-in-progress state, meaningful content, no detected error overlay or horizontal overflow, and `noindex, nofollow`. Local HTTP checks returned `no-store, must-revalidate` for the page and `no-store` on the API. Forged identity headers on the unconfigured local adapter did not grant access; the sampled API routes returned 503 without data. This is **not** proof that a hosted dispatcher strips forged headers.

Sites/Next/React guidance kept identity and bindings server-side, reused the installed tabs/checkbox/alert-dialog controls, and left unknown identity providers unconfigured. The completed-state dialog prevents accidental terminal transitions. Client requests retain fields on errors, use no persistent browser storage, and load independent lists in parallel.

## Remaining limitations and next work

Hosted ingress and direct-origin bypass tests remain necessary before setting `CM_OPERATOR_READY` or `CM_INGRESS`; neither flag has been enabled. No operator or customer data was provisioned into the website's database. The authenticated workspace UI has compiled but has **not** yet been exercised in a browser with a real trusted hosted identity. Only its unavailable gate was browser-verified; service/API lifecycle tests use injected test-only identities.

Observations/citations, three improvement slots, revision-specific approvals/publications, sourced outcomes and immutable report snapshots have since been added; see [delivery evidence](delivery-evidence.md) and [report snapshots](report-snapshots.md) for tests and isolated synthetic browser verification. Next implement report shares/sessions, complete history access, retention/recovery, OpenAPI and the full browser flow. Keep the original end-to-end objective active. These passing tests prove the documented slices, not the entire product or improved customer reach.
