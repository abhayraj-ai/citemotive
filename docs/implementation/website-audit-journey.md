# Local website audit-to-inquiry demonstration

2026-09-23 (America/Toronto). Local-only implementation under DEC-012/DEC-013. No hosting, customer scan, personal-data intake, outreach, payment or existing-database migration.

## What is available

The website now links `/demo` to `/demo/journey`, an interactive working surface using the existing Citemotive theme and installed components. It allows a visitor in the dedicated local preview to:

1. Choose FlowLedger's fixed fictional before or after sources.
2. Calculate the technical checks and save a real record in an isolated local D1 database.
3. Inspect the finding counts/limitations and reopen the saved record by URL.
4. Save a fixed fictional inquiry attached to that audit and receive its persisted receipt.

The browser demo uses the **synthetic-fixture creation mode**, not a live collector. It does not contact the example hostnames, query AI, request personal details or send anything to an email provider. The separate [controlled collection integration](collected-audit-creation.md) proves the signed service/collector-to-database path. These are complementary demonstrations, not a claim that the browser has scanned a customer website or proved increased reach.

The main customer audit/inquiry endpoints remain disabled. The normal Worker implementation of `/api/demo/journey/*` also returns 503; only explicitly enabled development middleware serves the fictional workflow. The ordinary website shows a clear local-preview-only message and retains the source comparison.

## Local runtime and data boundary

Run from the repository with Node v24.19.0 (the verified bundled runtime):

```sh
node --experimental-strip-types scripts/run-demo-preview.mjs
```

The preview is fixed to `http://127.0.0.1:5174/`. Its startup requires the fixed loopback host/port and strict-port mode, verifies the Host header, and enables only the dedicated demo paths. The entrypoint is separate from normal `dev`/`build`; production environment is refused. Vite's existing single-preview lock remains in use. `run-framework.mjs` now respects an explicitly supplied port instead of prepending a conflicting default.

The middleware creates a fresh test-owned temporary directory and D1 runtime, applies existing migrations there and inserts the synthetic consent fixture. It changes no existing database, bindings, schema, dependency or deployment settings. Only fixed before/after choices and saved demo audit IDs are accepted; arbitrary website URLs, customer emails and extra personal fields are rejected. An inquiry always uses the visibly disclosed fictional identity. The database lasts across page reloads while the preview runs and is disposed on normal shutdown/restart. It is not durable company/customer storage.

Sites guidance shaped the use of server-side D1 for records rather than browser-only simulated persistence. Browser session storage holds only a versioned temporary retry key plus the fixed variant or fictional audit ID. It does not hold a report, contact details or authoritative saved state. The exact same key and inputs are retained after an uncertain response and after reload. Controls for a replacement request remain disabled until that request is resolved. No automatic submission/retry occurs.

Existing creation/inquiry quotas remain in force, including two audit requests per example origin per hour and counting retries. The UI discloses this and displays a server-supplied wait where available. To test a deliberately lost save response in a fresh local preview, add `--lose-next-audit-ack`; this hides one successful audit response after persistence, without changing the stored result. The final user-facing preview was restarted **without** this option and with fresh fictional data.

## Verification

- Browser: after-example creation deliberately lost its first response; the retry key survived reload, the exact retry recovered the saved audit, and the UI displayed **11 pass / 0 review / 0 unknown**. The pending key was then cleared.
- Browser: saving the fixed inquiry returned a receipt, explicitly distinguishing storage from email/payment/booking. No real contact information was entered.
- Browser: the before example displayed **1 pass / 10 review / 0 unknown** at 390px width and retained the same audit URL/counts after reload.
- Browser: inspected desktop and 390×844 mobile screenshots. No horizontal overflow or framework error overlay was detected. The primary create action fits within the tested mobile viewport. Home navigation renders meaningful content. The final clean preview has an enabled create action and no detected overlay/overflow.
- HTTP: regular `/api/v1/audits` and `/api/v1/inquiries` still return unavailable; tests confirm the normal Worker demo routes return 503/no-store.
- Dedicated isolated-D1 tests cover before/after results, exact replay, fresh saved reads, one record/event per creation, fixed inquiry association/replay, rejection of arbitrary destinations/personal fields/production mode, and the strict temporary retry contract.
- Full regression: **195 tests passed, zero failures/skips**. Type checking and production build pass; 21 page/API routes are emitted. The build retains Vinext's route-classification warning. Development logs also show dependency-optimization and hot-reload context-renderer warnings; no corresponding user-visible failure was observed. These are not a claim of universal browser/accessibility or hosted acceptance.

The React review kept mutation handlers in client event handlers, keys in refs plus bounded tab-local retry state, runtime bindings on the server, finite request timeouts/cancellation, installed radio/button primitives, labelled controls and announced status/error messages. No new image assets or dependency installation were needed.

## Remaining work

Follow-up evidence: the [connected pilot rehearsal](pilot-journey.md) carries a record from these demo handlers through operator qualification, a complete synthetic 25-question/six-week delivery sequence, final reporting and revocation in the same isolated database. This is service-level integration, not a continuous website/operator browser journey.

The website now demonstrates the requested save/reopen/inquiry workflow locally, in addition to the source comparison and report walkthrough. Production ingress/service operation, cross-store restore/recovery, broader accessibility/security acceptance, company identity/contact/terms, deployment budget, authorized sales outreach and real customer outcome evidence remain unfinished. Do not call the business launched or claim improved reach from these fictional examples.
