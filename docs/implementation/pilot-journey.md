# Connected six-week pilot rehearsal

Date: 2026-09-23. Local synthetic verification under DEC-012. No real engagement, payment, AI query, customer-site access, external publication or hosting.

## Story and boundary

A fictional buyer creates a website-demo audit and inquiry; an operator qualifies that same inquiry, delivers a 25-question pilot, records exact-revision approvals, creates weekly/final reports, and grants then revokes report-specific customer access.

`tests/pilot-journey.test.mjs` now runs that connected **service/database** story in one fresh disposable Miniflare D1 database. It calls the actual demo, operator and shared-report handlers using Web Requests. Business records are not preinserted or relinked with SQL. Only migrations, the synthetic operator identity and the synthetic consent fixture are seeded directly.

This is not a continuous browser end-to-end test. At this milestone, the [website audit journey](website-audit-journey.md) and [operator browser fixture](delivery-evidence.md) had separate browser evidence. The later [connected browser demo](connected-browser-demo.md) verifies the initial inquiry-to-report handoff in one preview, but not this entire six-week sequence. The verification skill prompted this explicit separation rather than treating individually passing layers as proof of an integrated UI.

## Verified sequence

| Stage | Evidence in the connected rehearsal |
| --- | --- |
| Audit and inquiry | Create the fixed before example, retrieve its saved findings, submit/replay one fictional inquiry |
| Qualification | Anonymous operator access denied; allowlisted synthetic operator reads and qualifies the same inquiry |
| Pilot setup | Create/replay one pilot; inquiry becomes converted; its attached audit exposes all 11 findings |
| Activation | Activation without required agreement/questions rejected; 25 agreed synthetic questions and engagement references allow activation |
| Delivery | Baseline plus six follow-ups, each containing all 25 questions: 175 persisted synthetic observations |
| Change control | Three logical improvements; fourth rejected; a revised first improvement cannot reuse the old approval and needs new approval/publication evidence |
| Weekly reporting | Six cumulative weekly review snapshots; exact retries do not duplicate them; week-two snapshot remains unchanged after later revisions |
| Final reporting | Final snapshot contains the selected baseline/final samples, attached technical findings, three current revisions and separately unknown business outcomes |
| Customer access | Review requires the exact content digest; token exchanges for a report-scoped session; independent repeated reads return the same projection |
| Privacy and closure | Private notes, raw evidence sentinel, email, private manifest and access token excluded from customer payloads; another report rejects the session; completed pilot retains valid report access |
| Revocation | Revoking the share immediately rejects the existing session, bearer token and a new session exchange |
| Integrity | Exact record counts and an empty foreign-key check; test-owned database disposed on exit |

The six weeks are simulated with the existing injectable service clock, not elapsed customer delivery. Synthetic consent/agreement/publication records do not represent external authorization. The test invokes handlers directly; it does not prove a browser accepts or sends Secure cookies over a hosted TLS connection.

## Measurement assertions

Each fictional sample has 25 attempted questions, 24 successful observations and one unavailable observation. One successful recommendation assessment is unknown. Consequently, mention/citation denominators are 24 and the recommendation denominator is 23. The test asserts these denominators, unavailable/unknown counts and matching recorded conditions.

The invented assessments vary to exercise calculations. They are not estimates of likely results, collected AI answers or evidence of increased reach. All 12 weekly business-outcome records (referral visits and qualified leads) remain explicitly unknown. The final report selects the last week's two outcome records with their actual stated periods; it does not invent a six-week total.

Weekly snapshots use cumulative reporting windows to include the original baseline alongside that week's follow-up. This tests the existing report-period contract; it does not change the approved offer or require a particular customer reporting window.

## Reproduction

From the application repository, using the verified Node v24.19.0 runtime:

```sh
node --experimental-strip-types --test tests/pilot-journey.test.mjs
```

The standalone rehearsal passed with zero failed/skipped tests. No environment credentials, external APIs, new dependencies, schema changes or production readiness flags are needed. Local runtime sockets are required by Miniflare. Migration execution is limited to the newly created test-owned temporary directory.

The full regression command, `node --experimental-strip-types --test tests/*.test.mjs`, also passed: **196 tests, zero failures, cancellations or skips** (approximately 16 seconds on the verified bundled runtime). This change adds test/documentation files only; the application build and browser checks were not rerun or claimed as fresh evidence in this turn.

Expected final counts: one audit, one inquiry, one pilot, 25 question items, 175 observations, three improvements/four revisions, 12 outcomes, seven report snapshots, one share and one session. Both the share and its derived access are unusable after revocation.

## Remaining acceptance

Follow-up: the [connected browser demo](connected-browser-demo.md) now verifies the inquiry-to-pilot-to-initial-report handoff in one local preview, including customer refresh and revocation. Broader six-week delivery browser coverage is still distinct from this service rehearsal.

- Extend the connected browser handoff to broader delivery, correction and failure cases; the six-week service rehearsal is not equivalent browser coverage.
- Hosted identity, transport, persistence/recovery, maintenance and deployment acceptance remain unverified/unapproved as documented in the capability register.
- Actual willingness to pay, fulfillment economics and improved customer outcomes remain unproven.
- The [sales and launch review](../sales-launch-review.md) remains a draft; this rehearsal supplies no authority for external sharing, outreach, spending or onboarding.
