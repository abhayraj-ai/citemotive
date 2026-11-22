# Browser delivery evidence and customer projection

Verified 2026-09-24 (America/Toronto), under DEC-012. Local, fictional records only. No code, schema, provider configuration, customer website or live feature was changed.

## Story and scope

Continue the existing fictional pilot in `/demo/workspace`: record an observation, a page proposal and its external-evidence records, and an unavailable analytics outcome; select those records into an immutable report; review it through customer access and revoke that access.

This extends the [initial browser handoff](connected-browser-demo.md). It does not replace the separate [six-week service rehearsal](pilot-journey.md), certify manual keyboard/date-picker usability, or prove actual customer delivery or improved reach.

## Authoritative results

The existing preview session was confirmed running before testing; it was not restarted. The same disposable database and `FlowLedger fictional connected demo` pilot were used. All mutations went through the visible forms' React submit handlers and the real operator service via the local-only adapter. No business records were inserted directly into SQL or by direct API POST/PATCH calls.

| Boundary | Observed evidence |
| --- | --- |
| Observation form → service → refreshed list | Confirmed POST 201; subsequent GET 200 and report selector displayed the saved fictional observation |
| Page proposal → approval → publication record | Proposal POST 201; approval and publication PATCH 200; revision 1 displayed `proposed`, then `approved`, then `published` |
| Approval matching | Publication submit was disabled until a matching current approval was selected |
| Outcome → report selector | POST 201; saved AI-referral-visits outcome displayed `Unknown`, not zero |
| Selection → immutable report | POST 201; reviewed projection contained the selected observation, exact change revision and outcome |
| Customer access | Issued local link opened `/demo/reports/40f0da896eda0b7943bb77ae05966547`; fragment removed; token-free mobile reload retained access |
| Private/public boundary | Customer-rendered text excluded the distinct private observation, approval, publication and analytics reference markers and the fictional approver name |
| Revocation | Operator displayed revocation confirmation; same browser session then rendered `This report is unavailable` and hid report content |

The observation is an authored test example labeled `Fictional demo engine — no live model`. Its final saved mention, recommendation and citation assessments are all unknown. The report shows one successful recorded run, `0 / 0` assessed for each metric, unknown rates, no follow-up, and no calculated comparison. A successful record here does not mean an AI model was queried.

The publication record uses invented external-evidence references. No real approval was obtained and no website was published. The customer view explicitly distinguishes an operator-recorded publication from an actual Citemotive publish action.

The report period is 2026-09-23T04:00:00.000Z through 2026-09-24T04:00:00.000Z, end exclusive. Its summary and limitations explicitly identify a fictional, single-question delivery rehearsal, not the complete 25-question engagement. No technical audit findings were selected in this new report; the earlier initial report remains separate.

## Browser automation limitations and diagnostics

An initial automated save attempt did not persist an observation: the UI and an authenticated read both returned an empty list. A commentary update claiming it saved was corrected immediately after that check. That attempt's response status was not captured, so its root cause is not established.

For the controlled reproduction, the visible fields were populated through the DOM and validated with the browser's native `checkValidity()`. An automated button-click attempt did not appear in the installed fetch-status trace. Calling the visible form's `requestSubmit()` then produced the confirmed 201 and refreshed data. Subsequent proposal, approval, publication, outcome and report saves used this same form-submission approach. Dropdowns, checkboxes, navigation and access controls were exercised through the automation tool. Some dropdown interactions required a fresh snapshot after the closing overlay stopped covering the next target.

These results verify React form handlers, request contracts, persisted records, refresh and report rendering. They do **not** establish that every ordinary pointer click, native date input or keyboard sequence works. No application defect or fix is claimed from the ambiguous automation behavior. Do not count an automation command returning `Done` as a successful save without checking the resulting request and state.

The earlier server log contained renderer warnings and a hydration warning involving an automation-added `data-__ab-ci` attribute. The fresh browser session's error inspection returned no JavaScript errors; tested customer views had no detected framework overlay. This does not erase or resolve the earlier warnings.

## Visual and access checks

Desktop and 390-pixel-wide mobile customer-report screenshots were inspected. Both rendered the fictional banner and report, with no detected horizontal overflow at the sampled viewport. Mobile reload showed the saved summary and unknown outcome. This is sampled rendering evidence, not whole-page accessibility certification.

Screenshots remain in the local automation output directory:

- Desktop: `/Users/viprasingh/.agent-browser/tmp/screenshots/screenshot-1790222653963.png`
- Mobile: `/Users/viprasingh/.agent-browser/tmp/screenshots/screenshot-1790222682154.png`

The new test link was revoked and the automated browser closed. No access token is recorded here. The running preview retains the fictional records until its disposable database is reset; report IDs are not durable seed fixtures. To inspect the saved report, open the pilot from `/demo/workspace` and select the weekly report ending `2026-09-24T04:00:00.000Z`. The revoked customer URL alone no longer grants access.

## Verification accounting and remaining work

No source implementation changed, so the prior 198-test/typecheck/build milestone was not rerun or represented as new evidence. This turn adds observed browser/service/data assertions and documentation. Ordinary customer routes, hosted identity, hosted audit transport, recovery acceptance and launch approvals remain outside this local rehearsal.

Real customer validation and the operating-country/entity and infrastructure-budget inputs in the [launch brief](../launch-readiness.md) remain outstanding. Additional tests must not be described as establishing a launched company or real commercial outcomes.
