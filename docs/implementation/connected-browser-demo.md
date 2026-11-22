# Connected local browser demonstration

2026-09-23 (America/Toronto). Implemented under DEC-012: fictional local demonstration only. No deployment, spending, real customer input, outreach, payment or external website publication.

## What changed

The dedicated preview now connects `/demo/journey` to `/demo/workspace`. An inquiry created in the audit demo appears in the actual operator workspace, using the same disposable D1 database. The workspace can record fictional qualification, pilot setup, question agreements, delivery evidence, reports and access links through the existing services.

Demo-issued report links use `/demo/reports/{id}#token=…`. That page visibly identifies the report as fictional and uses the existing confidential-report component. The fragment is removed on opening; refreshing uses the existing scoped session cookie. No link or email is sent automatically.

The normal operator component still defaults to `/api/v1/operator`; only the explicit demo mode selects `/api/demo/workspace`. Its evidence and report children reuse the same request function and domain rules. Report links default to `/reports` outside demo mode. There is no alternate implementation of pilot activation, approvals, report calculations or sharing.

## Isolation and access

- The existing opt-in Vite plugin still requires development mode, a fixed `127.0.0.1:5174` listener, strict port selection and the matching Host header.
- Its fresh temporary D1 database seeds one fictional allowlisted operator and the existing consent fixture. No existing database, identity or readiness flag is modified.
- `/api/demo/workspace/*` delegates to the real operator handler with that fixed synthetic identity. Origin, CSRF, operator allowlist, quotas, input validation, version guards and idempotency remain enforced.
- Only this local plugin intercepts `/api/v1/shared-reports/*` for its isolated demo database. The unchanged path preserves the real report-scoped Secure/HttpOnly/SameSite cookie contract. Hosted report-access readiness checks are unchanged.
- Both new service adapters reject nonlocal origins or non-synthetic environments before touching data. They mark their responses `x-citemotive-demo: isolated-synthetic` and `no-store`.
- The normal Worker implementation of the demo workspace API always returns 503. No application route imports the synthetic identity adapter. The workspace UI stays unavailable unless it receives a successful, marked response from the local adapter.
- Demo operator request bodies are bounded to 128 KiB, matching the existing operator contract. Audit/inquiry/shared-access middleware requests retain the 16 KiB bound and the 30-second local ingress deadline.
- The operator forms accept free text. Their disclosure instructs use of invented information only; do not describe this as an automatic detector or blocker for personal data.

The local identity adapter is not hosted authentication proof. Loopback testing does not establish remote ingress trust, provider isolation or production authorization.

## Reproduction and walkthrough

Run the existing dedicated preview command with the verified Node v24.19.0 runtime:

```sh
node --experimental-strip-types scripts/run-demo-preview.mjs
```

Do not start a second instance while the existing preview runs. This command creates disposable data; normal shutdown/restart removes it. The Vite restart needed to load the new adapter reset the previous fictional preview records. The connected browser verification then created new fictional records, which were left available in that running preview.

1. Open `http://127.0.0.1:5174/demo/journey`, save a fixed example audit, and save its fictional inquiry.
2. Follow **Continue in the fictional delivery workspace**. Select the same inquiry and mark it qualified.
3. Create a draft pilot with invented company/scope information. Record fictional engagement references and a 25-question agreed revision. Activate the pilot.
4. Use the existing delivery forms for fictional observations, changes and outcomes. These forms record evidence; they do not query AI or publish websites.
5. Save a report with deliberately selected evidence. Review the exact customer projection before issuing a link.
6. Open the local link, reload without its fragment, then revoke it from the workspace and check that the existing browser session loses access.

No localhost URL is an externally usable hosted demo. External sharing and hosted publication remain separately gated.

## Actual browser evidence this turn

The following path was performed using the rendered controls and existing form submissions, not direct API seeding:

- Created and saved the after-example audit: 11 technical passes, not an AI visibility score.
- Saved its fictional inquiry, followed the new handoff link and found that inquiry in the same workspace.
- Qualified it and created `FlowLedger fictional connected demo` as a draft pilot.
- Saved a fictional engagement agreement and exactly 25 invented buyer questions with fictional agreement evidence; activated the pilot.
- Created an initial weekly report selecting all 11 attached technical findings. The report explicitly states that no AI observations, page-change evidence or business outcomes were collected in this browser sample.
- Reviewed that snapshot and issued its local link. Opened the fictional customer view, confirmed the token fragment was removed, and reloaded the token-free URL successfully using its session.
- Returned to the same pilot/report in the mobile workspace and revoked the link. The existing session then showed “This report is unavailable” and hid the report.
- Verified home navigation, meaningful rendering and no detected framework overlay. Browser error inspection returned no JavaScript errors.

Native date/date-time fields did not retain the automation tool's ordinary fill input. Verification populated those visible DOM inputs directly before pressing the normal Save buttons. The 25-question textarea was also populated through the DOM. This does not certify manual date-picker usability or every keyboard interaction.

Desktop and 390×844 mobile screenshots were inspected. The mobile workspace initially put the inquiry below the first viewport; the notice was shortened, the heading made compact, and detailed instructions moved into a disclosure. After the change, the complete first inquiry card ended at approximately 795 px, within the 844 px viewport. The tested workspace/report screens had no horizontal overflow or detected framework overlay. This is sampled responsive verification, not a WCAG or cross-browser certification.

The browser sample is an **initial-report handoff**, not six weeks of fulfillment. The separate [connected six-week service rehearsal](pilot-journey.md) verifies 175 synthetic observations, three change slots, revision-specific reapproval, six weekly reports and a final report in one database. Do not conflate those service assertions with browser actions performed this turn.

## Regression evidence

- `tests/demo-workspace.test.mjs`: 2 tests pass. Covers environment/origin refusal before database use, disabled Worker route methods, shared audit/inquiry/pilot association, CSRF/origin controls, allowlist revocation and an unavailable report response.
- Full suite: **198 tests passed**, zero failures/cancellations/skips, with bundled Node v24.19.0.
- `npx tsc --noEmit` and `npm run build`: pass after the final UI changes; 24 routes emitted. Existing Vinext route-classification/dependency-optimization warnings remain; no corresponding failure was observed.
- Ordinary local customer audit POST, inquiry POST and operator `me` still return 503 (`AUDIT_UNAVAILABLE`, `INTAKE_UNAVAILABLE`, `OPERATOR_UNAVAILABLE`). Their production activation was not enabled by the demo.

Sites guidance kept records on server-side D1 and the first viewport action-oriented. Next/React guidance kept runtime adapters outside client code, reused existing primitives/services, retained default live paths, and used bounded/cancelled readiness checks. Browser verification drove the compact mobile framing. No new dependencies, schema or contract amendments were introduced.

## Remaining work

Follow-up: the [browser delivery verification](browser-delivery-evidence.md) now covers selected observation, page-change approval/publication evidence, unknown outcome and customer-report projection using the same local pilot. It records form-automation limitations and does not claim full six-week browser coverage.

The core inquiry-to-report browser handoff is now connected. Broader browser coverage of delivery/correction/failure/accessibility cases remains, alongside hosted identity/transport/recovery acceptance. The business still needs concrete contracting/contact/payment/launch inputs and real customer validation. Fictional demonstrations do not prove improved reach or make the company launched.
