# UX design

Version: 0.1. Prepared: 2026-09-23.

Status: **Approved on 2026-09-23 (DEC-010).** The founder replied “yes” to the explicit request for UX v0.1 and AMEND-001 v0.1; the amendment has its own approval record (DEC-011). This is an approved documented interaction/content direction, not an implemented or visually verified prototype. Based on the approved [PRD](product-requirements.md), [business scope](business-plan.md), and [LLD direction](architecture/lld.md). No application, design asset, hosting, or sales changes are made by recording approval.

## Approved scope

The journeys, screen responsibilities, interaction states, layout direction, and draft product copy below are approved. [AMEND-001](architecture/report-access-amendment.md) for refreshable confidential reports was explicitly approved separately in the same reply; it is not inferred from UX approval alone.

The design serves two tasks: help a small B2B software company understand its technical discovery gaps and request a managed pilot; help an authorized operator deliver that pilot with traceable evidence. It is not a self-service SEO analytics platform or a checkout funnel.

Product Design guidance shaped the task-first flows, explicit states, and reuse of existing styling. No saved Product Design context was found. Existing [CSS tokens](../app/globals.css) provide a starting direction: light neutral surfaces, dark text, orange accents, system sans-serif type, restrained borders and rounded cards. These are source observations, not a claim that the current UI meets accessibility or visual-quality requirements.

## Experience principles

- Give the free technical audit without collecting an email first. Invite a pilot conversation after showing useful findings; permit direct inquiry without an audit.
- Separate technical checks, manually sampled AI visibility, and sourced business outcomes. Explain unknowns rather than replacing them with a score or zero.
- One obvious primary action per screen. Show the result of a save, not an invented subsequent email, booking, payment, or publication.
- Keep private operator notes and customer details visibly separate from the exact customer report preview.
- Preserve work during recoverable errors. A spinner is not evidence that work succeeded, and navigating away is not proof a server operation was cancelled.
- Require customer approval of the exact proposed change revision before recording publication. The operator records external evidence; the customer report is read-only.

## Journeys

| Journey | Sequence | Completion means |
| --- | --- | --- |
| Free audit | Homepage → enter HTTPS origin → bounded scan → saved report | Observed technical findings saved with limits and date; no visibility claim |
| Pilot inquiry | Audit or homepage → inquiry form → receipt | Inquiry durably received; no meeting/payment/email promise |
| Pilot setup | Operator inbox → qualify → draft pilot → record agreements → agree 25 questions → activate | Agreed scope/access/payment arrangement/start date recorded; not an automatic charge |
| Pilot delivery | Record baseline → propose up to three improvements → record customer approval → record publication → collect follow-up | Traceable work and evidence, not an assertion that software published changes |
| Reporting | Select evidence → generate snapshot → review customer view → issue link → customer reads | Exact reviewed report shared by link; no automatic message sending |

## Information architecture and screen inventory

These are proposed page paths, distinct from the approved API endpoints. They are not live route promises.

| Screen / proposed path | Main content and primary action | Access |
| --- | --- | --- |
| Home `/` | Value proposition, origin input, audit limits, workflow, pilot offer, FAQ; **Run free audit** | Public |
| Audit `/audits/{id}` | Domain/date, complete or partial status, findings, limitations; **Discuss a pilot** | Unlisted public-data report; 90-day retention |
| Inquiry `/inquire` | Name, email, website, challenge, consent; **Send inquiry** | Public; optional originating audit association |
| Inquiry receipt, same page state | Received confirmation and receipt reference; **Back to audit/home** | Only the response receipt, never a public contact-record lookup |
| Operator entry `/operator` | Sign-in/authorization state, then inbox/pilot navigation | Verified identity plus active allowlist |
| Inquiry list/detail `/operator/inquiries[/id]` | Status filters, contact context, notes, associated pilots; **Create draft pilot** when appropriate | Operator only |
| Pilot workspace `/operator/pilots/{id}` | Overview, Questions, Observations, Improvements, Outcomes, Reports | Operator only |
| Operator report review, within Reports | Exact frozen customer view alongside a clearly separate internal evidence panel; **Create access link** | Operator only |
| Customer report `/reports/{id}` | Period, sampled visibility, delivered changes, sourced outcomes, limitations; **Close report access** under AMEND-001 | Valid report capability/session only; shell reveals no customer details |
| Privacy `/privacy` | Accurate data use, retention, contact/request process | Public, but final policy/contact content requires launch review |

No customer account settings, billing portal, shopping cart, invite management, automated outreach, or public example containing real customer evidence. Omit a sample-report link until a clearly labeled synthetic example is approved; never leave a broken link or imply a demonstration is a real result.

## Public flow details

### Home and audit input

On desktop, put a concise value proposition beside the audit input; on mobile, stack the heading, explanation, and form before secondary content. Keep navigation limited to How it works, Pilot, FAQ, and the audit action. Operator access belongs in a secondary location, not as the customer CTA.

Proposed copy:

| Element | Draft text |
| --- | --- |
| Heading | Help buyers understand and discover your software. |
| Supporting copy | Start with a free technical website audit. Then test improvements through a six-week managed pilot with evidence you can review. |
| Input label | Website homepage |
| Input hint | Enter a public HTTPS homepage, such as https://example.com. |
| Button | Run free audit |
| Limitation beside form | Checks technical foundations—not actual AI recommendations or guaranteed reach. |
| Offer | US$1,500 · six-week managed pilot · no automatic renewal |
| Offer CTA | Discuss a pilot |

Do not imply payment timing, tax inclusion, available start slots, a reply deadline, established customers, guaranteed results, or third-party endorsements. Scope remains 25 agreed buyer questions, baseline observations, up to three customer-approved page improvements, weekly evidence logs, and a final report. Additional delivery ideas marked pending in the business plan are not included as promises.

Trim outer whitespace; otherwise do not silently strip paths/query parameters or change a submitted domain. Show a field error with a suggested homepage format for invalid inputs. Do not collect contact details to reveal results.

### Audit processing and result

Disable duplicate submission while the request is pending, retaining the same idempotency key for a retry of that request. Show “Checking your website…” without fabricated completion percentages or check-by-check progress the synchronous API does not provide. Explain that leaving may not stop the server operation. Scan timeout is not a delivery-time guarantee.

On success, navigate to the saved audit URL. Show site origin, checked time/timezone, check version, report-retention notice, and a prominent partial-results message when applicable. A compact summary can count findings by Pass / Review / Unknown; it must not turn those counts into an AI ranking score.

Each finding has a textual status, what was observed, evidence URL/status/date where available, suggested action, and limitation. Expandable details must work by keyboard and expose expanded state. External evidence URLs are validated safe link schemes and never automatically fetched by the viewer.

Unknown is neutral and explicit: “We could not verify this check.” A missing optional sitemap is not the same as a blocked crawler. Place “This audit does not measure AI recommendations” beside the summary and the pilot CTA, not only in the footer. Expired audit reads offer a new audit or direct inquiry; do not show a fake empty report.

### Inquiry and receipt

Use a single-column form with persistent labels, sensible autocomplete, required-field indicators and inline errors. Prefill website/audit context only from public audit data; contact information never travels in URL parameters. Challenge hint: “What would you like to improve about how buyers find your product?”

Consent is an unchecked required checkbox with proposed wording: “I agree that Citemotive may use these details to respond to this inquiry.” Link to the approved privacy notice once available. This is not consent to a marketing subscription. Final policy/entity/contact details remain a launch blocker; no fake business email or placeholder privacy link in a public release.

After durable success, replace the form with “Your inquiry has been received” and the receipt reference. Supporting text: “This does not book a meeting or start a paid pilot.” No automatic email confirmation or response-time promise. Unsaved input survives recoverable errors in the current page; navigating away or reloading before save is not advertised as draft preservation.

## Operator experience

Use a compact workspace navigation: Inquiries and Pilots. Show authenticated operator identity and a real sign-out action only once identity integration is approved and verified. Sign-in alone never reveals the workspace; unauthorized users see an access-denied explanation, not partial customer data.

| Workspace area | Interaction and safety requirement |
| --- | --- |
| Inbox | Paginated summaries and explicit status filters; empty vs loading vs failed states. Open detail to read contacts/notes. Save notes as additions, not invisible edits to original submissions. |
| Pilot overview | Show lifecycle, scope, agreement references, start date and setup checklist. “Activate pilot” explains unmet requirements; “Record payment arrangement” never reads “Payment received” without appropriate sourced evidence. |
| Questions | Show `n of 25` and revision/agreement state. Editing creates a draft revision; display changes and affected comparisons before recording new agreement. No silent inheritance of customer approval. |
| Observations | Enter exact prompt, conditions, platform/date, source and response; separate Mentioned / Recommended / Cited controls with Yes / No / Unknown. Unavailable/failed runs disable yes/no assessments and require a reason. No defaulting to No. |
| Improvements | Show up to three logical page changes, each with version history. “Record customer approval” identifies exact revision and external evidence. “Record publication” requires that revision's approval; never label it “Publish to website.” |
| Outcomes | Separate referral visits and qualified leads, with periods, sources and definitions. A missing-data option is distinct from zero. Overlapping records are not silently added together. |
| Reports | Select evidence/period, create snapshot, preview exact customer projection, then explicitly confirm review before issuing a link. New edits create a new snapshot; old shared snapshots do not change automatically. |

Changing a saved record while another operator has changed it shows a conflict notice, the current server version, and the user's unsaved values side by side where practical. Never automatically overwrite or discard the user's work. Expired login may preserve the in-memory draft while access is restored; no sensitive local-storage autosave is introduced without another approval.

Customer approvals remain external to this MVP. The operator can copy the proposed revision text to an authorized customer communication channel, then record the response reference. This UX does not authorize sending messages, establish an electronic signature, or add customer approval buttons to the report.

## Report presentation and access

The report should read as an evidence summary, not an operator dashboard. Order: customer/product and period; measured observations with denominators; customer-approved changes and publication dates; sourced referral/lead outcomes; limitations and next agreed steps. No operator-only navigation, contact records, private approval proof, or raw model responses appear in this view.

Use simple counts and tables before charts. A rate is labeled, for example, “Recommended in 4 of 20 eligible recorded responses,” not “20% of buyers.” Demonstration numbers must be visibly synthetic. Display unavailable outcomes as “Not measured” with a reason; zero is displayed only when actually recorded. Label before/after comparisons as observational and identify changed questions or collection conditions.

For link creation, show the expiry date/time and forwarding warning: “Anyone with this link can view this report until it expires or is revoked.” Copy the full link only on an explicit operator action; never automatically email or copy it. If the clipboard operation fails, offer a one-time selectable link and warn that its secret cannot be retrieved later. Reloading that screen leaves link metadata only; the operator can revoke and issue a new link.

**Approved refresh design under AMEND-001:** opening the original link establishes a report-only browser session lasting at most 24 hours and never beyond the original seven-day link expiry. Normal refresh works while that access is valid. After it ends, the user reopens the original unexpired link; expired/revoked links show the same generic unavailable state. No customer account is required. This describes required behavior, not an implemented feature.

Display: “This browser can access this report until [time]. On a shared device, close report access when finished.” **Close report access** removes the current browser session for this report, not the underlying share link or another person's session. Do not claim that closing the browser necessarily ends access. Report revocation prevents subsequent reads; it cannot retract a previously downloaded copy or erase content already seen.

If required cookies are blocked, explain that refreshable access could not be established; offer opening the link in a browser that permits the necessary first-party cookie. Do not silently fall back to storing a secret in local/session storage. A bearer-only in-memory viewing fallback is not part of this proposed UX.

## Common states and recovery

| State | What the user sees | Action |
| --- | --- | --- |
| Loading | Meaningful activity label, no false progress or blank layout jump | Wait; no duplicate mutation |
| Empty | Explanation that no records exist yet | Appropriate first action, not a fabricated chart |
| Field error | Error beside field plus linked summary where useful | Correct input; keep all other values |
| Rate-limited | Explain temporary limit and retry time from server | Retry when allowed; preserve current input |
| Uncertain save | “We couldn't confirm the save yet” | Reconcile using the same retry key, not start a new submission |
| Stale record | Explain another change occurred; retain draft | Review current version before resubmitting |
| Session expired | Explain access ended without leaking record content | Operator sign-in or reopen original report link as applicable |
| Report unavailable | Generic missing/expired/revoked response | Contact the person who supplied the link; no guessed support address |
| Service unavailable | Honest inability to complete the action | Retry later/direct inquiry if its service is available |

Keep success messages proportional: “Saved,” “Inquiry received,” “Approval recorded,” and “Link created” name the actual completed action. Browser back/forward navigation must not replay writes or expose a previously authorized report from an application cache after a failed revalidation. Revalidate on returning to a protected view; no offline report cache or service-worker caching.

## Responsive, visual, and accessibility direction

Retain the scaffold's restrained neutral/orange direction as a proposal, without treating its existing colors or layouts as approved pixel specifications. Preserve the Citemotive name. Use system fonts initially; no new font service, imagery purchase, logo generation, or asset licensing is implied.

Public pages are spacious and single-purpose; operator screens are denser but use clear labels and stable navigation. On narrow screens, stack form controls and report sections, turn data rows into labeled records where this preserves comparison, and provide an accessible horizontal table container only where needed. Avoid fixed-position bars that cover inputs or keyboard focus.

Target WCAG 2.2 AA as an implementation acceptance goal, not a current compliance claim. Check text contrast, visible focus, keyboard operation, semantic headings/landmarks, associated labels/errors, screen-reader status announcements, zoom/reflow, and pointer target sizes. Do not convey pass/review/unknown or approval state through color alone. Respect reduced motion and avoid unnecessary animation. [W3C WCAG 2.2 quick reference](https://www.w3.org/WAI/WCAG22/quickref/).

Test at 320 px, 390 px, tablet and desktop widths, with text zoom, long domains/names, empty content, large evidence sets and error messages. Check the existing orange/white controls rather than assuming their contrast is sufficient. Any material visual change should be presented for review before adopting it; this document is not a screenshot-level sign-off.

## UX acceptance scenarios

1. A visitor completes an audit without giving an email; refresh loads the same saved public report within retention.
2. A partial audit clearly separates observations from unknown checks, and never implies actual AI recommendations.
3. A visitor submits a valid inquiry once despite a lost response/retry, sees a receipt, and receives no claim that a meeting/payment/email happened.
4. Unauthorized identities cannot view customer information even through direct routes.
5. An operator understands why a pilot is not ready to activate, sees exactly 25 agreed questions, and cannot record a fourth logical improvement.
6. Revising a change visibly requires new approval; publication is recorded only against the matching approved revision.
7. Unknown observations and missing outcomes remain visibly different from No/zero; comparisons disclose sampling conditions.
8. The operator can inspect the exact immutable customer report before creating a link, and understands the one-time token/forwarding behavior.
9. With AMEND-001 approved and implemented, the customer refreshes without a login while the session is valid; expired/revoked access is denied and close-access works across tabs on the next read.
10. Primary actions, errors, dialogs and evidence details work with keyboard/screen-reader use and narrow layouts.

These are proposed test scenarios, not completed usability studies or browser verification. No screenshots, visual mockups, or live-user research were created in this documentation pass.

## Approval boundary and next step

UX approval covers the documented flow/state/layout direction and draft product copy, not a final privacy policy or new commercial promises. AMEND-001 has its own explicit approval (DEC-011). The [implementation and verification plan](implementation-plan.md) is now active under DEC-012; provider, identity, egress and recovery capabilities must still be verified before live use.
