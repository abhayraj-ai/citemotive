# Decision log

All entries below occurred on 2026-09-23. Message excerpts, rather than invented timestamps or message IDs, identify approval evidence.

| ID | Decision | Status | Evidence and scope |
| --- | --- | --- | --- |
| DEC-001 | Use Citemotive as the working brand | Approved | Founder selected “Keep Citemotive.” No incorporation, domain purchase, or legal clearance was approved. |
| DEC-002 | Require explicit approvals for business and technical plans | Superseded for routine execution by DEC-012 | Founder requested approval before actions, explicitly including API design, DB design, HLD, LLD, and business decisions. Historical design approvals remain recorded. |
| DEC-003 | Focus on small B2B software companies; free website audit leading to a US$1,500 six-week pilot; first validation target of two paying pilots | Approved | Founder responded “Continue” to the business-scope approval request. Assistant explicitly recorded that interpretation in the next response. |
| DEC-004 | MVP scope and acceptance criteria v0.1 | Approved | Founder responded “Approved.” to the product-requirements proposal, adding the documentation requirement. See product-requirements.md. |
| DEC-005 | Keep all plans under the project's docs folder | Active requirement | Founder: “all these plan should be kept under the repo under docs folder for reference”. |
| DEC-006 | HLD v0.1 architectural direction | Approved | Founder replied “Approved” directly after the HLD review. Covers one application, bounded synchronous public audits, restricted operator workspace, durable records, operator-assisted observations, and the provisional React/TypeScript/Sites/D1 direction. Does not approve final provider activation, costs, API/DB/LLD/UX designs, implementation, or deployment. |
| DEC-007 | API design v0.1, including revocable seven-day pilot report links | Approved | Founder replied “Approved” directly after the API-design review asking explicitly about the report-sharing model. Covers the versioned contracts, public/private access boundaries, manual evidence and approval recording, retry/concurrency rules, and initial limits subject to runtime validation. Forwarded-link access was disclosed and accepted. Does not approve DB/LLD/UX designs, implementation, provider activation, spending, or launch. |
| DEC-008 | Database design v0.1, including retention defaults | Approved | Founder replied “yes” directly after the database-design approval request. Covers the relational model, integrity/history/access rules, retention/deletion design, and migration/recovery requirements. Does not authorize schema creation, migrations, actual deletion, provider activation, spending, implementation, or launch. |
| DEC-009 | LLD v0.1 direction, with report-refresh behavior reserved | Approved | Founder replied “Approved” to the LLD review asking explicitly to reserve report-refresh behavior for UX. Covers module boundaries, processing, guarded writes, security, and recovery direction. Does not approve report sessions, waive PRD AC-03, amend the API/DB, authorize implementation, or certify provider capabilities. |
| DEC-010 | UX design v0.1 | Approved | Founder replied “yes” to the explicit request to approve both UX v0.1 and AMEND-001 v0.1. Covers documented journeys, screens, states, layout direction, draft product copy, and accessibility targets. Not screenshot-level sign-off, final legal/privacy copy, implementation, or publication approval. |
| DEC-011 | AMEND-001 v0.1: refreshable confidential reports | Approved | The same “yes” explicitly approved the separately identified amendment. Adds report-scoped cookie sessions lasting at most 24 hours and never beyond share expiry, session exchange/close endpoints, session storage, and associated controls/tests. Base API/DB/LLD v0.1 plus AMEND-001 form effective design v0.2. Does not authorize code, migrations, provider activation, spending, or launch. |

## Outstanding decisions

### DEC-012 — Implementation and autonomous execution

Approved on 2026-09-23. The founder accepted implementation and then instructed: “you're in auto approve mode now” and “build this end to end solution and this company,” including examples, demos, and showing them on the website. This instruction is also recorded as the active task goal.

Implementation-plan v0.1 is now active. Routine implementation, synthetic tests, demo authoring, documentation, and ordinary reversible setup can proceed without repeated approval questions. The earlier blanket pause on coding is superseded. Existing approved scope, price, privacy boundaries, and honest measurement still apply. Autonomous execution is not evidence that the company is incorporated, that a prospect agreed, or that a provider capability works. No authority is inferred for unspecified purchases, destructive changes to unknown data, legal commitments, or unsolicited outreach using an unchosen sender.

An existing private Sites source checkout has been opened, initializing Git inside `answertrail/`; no commit, push, hosted version, or deployment has been created. The initial technical demo uses a fictional `.example` company. Its check results are computed from fixtures, not customer performance claims.

- Final hosting/provider selection, operational capabilities, identity integration, and cost envelope; the HLD direction is approved.
- Operational verification remains outstanding; implementation and verification plan v0.1 is approved and in progress under DEC-012.
- Final visual review, privacy/legal copy, and sales collateral; approved draft product copy is not permission to publish.
- Launch audience, custom domain, operational budget, and payment configuration.
- Customer-facing business email and authorized outbound sender.
- Prospect selection, outreach channels, recipients, messages, and follow-up cadence.
- Contracting entity, commercial terms, and fulfillment start dates before accepting an engagement.

## Scoped architecture amendment

### DEC-013 — Isolated audit execution (local prototype approved)

[AMEND-002 v0.1](architecture/audit-transport-proposal.md) is approved for an isolated Node.js audit service architecture and local controlled-target prototype while retaining the existing application and D1 model. The founder replied “yes” to the request to build and test the local-only prototype, explicitly excluding deployment, spending and customer-site scans. This interpretation was stated before implementation. It changes the single-deployable HLD assumption and authorizes local internal-contract, adapter and controlled-network testing work. Provider choice, remote deployment, spending, service activation, hosted internal-protocol acceptance and live customer scans remain separately gated. Research found no verified current-host destination-pinning path; absence of proof is not a claim that all possible provider approaches are impossible.

## Historical context, not active approval

The initial discussion suggested a US$1,000–US$2,000 pilot pricing experiment. The approved business-scope proposal selected US$1,500. Treat the broader range as superseded, not as permission to vary prices.

An initial first-month plan suggested ten interviews, three sample audits, two paid pilots, and internal automation. Only the two-paying-pilots validation target is part of the approved business scope. The interview, audit, outreach, and automation execution plan remains a proposal.

Local implementation and a private project registration began under the founder's earlier broad instruction: “You have the complete control of building and selling this product.” Work was paused after DEC-002. These earlier actions do not waive any subsequent design gate.

## Future entries

Append approvals, rejections, revisions, and supersessions here. Do not replace pending decisions with approved status unless the founder approves the relevant proposal.

### DEC-014 — Canada and infrastructure planning budget

Recorded 2026-09-24. Founder supplied operating country **Canada** and infrastructure planning budget **CAD 50/month**. Founder asked what incorporation means; legal/entity status and province are therefore **unknown**, not inferred to be incorporated or unincorporated. The budget is a planning ceiling, not authorization to activate providers or incur charges. Hosting/provider/region, currency conversion, usage charges and tax must be evaluated against it before a concrete spending proposal.

The same message asks whether Citemotive can expand into marketing/PR campaigns for products or people. This authorizes explanation and proposal preparation, not a scope pivot, new integrations, publication, advertising spend, outreach or representation of a public figure. See [marketing/PR direction discussion](marketing-pr-direction.md). The existing business scope and pilot price remain unchanged pending a specific new approval.

### DEC-015 — Expanded marketing/PR build and Toronto

Recorded 2026-09-24. Founder: “You're in auto approve mode. Go ahead achieve all the above and build the website complete too,” requesting competitor review, feature coverage and differentiation, and stating “I am based in Toronto.” Operating location is therefore Toronto, Ontario, Canada. The broader marketing/PR product direction and routine research, design and implementation may proceed without repeated design-approval questions. This supersedes the proposal-only boundary for that direction in DEC-014, not the historical record itself.

Maintain CAD 50/month as the infrastructure planning ceiling. Legal/entity status is unknown. Do not infer customer-account authorization, authority to represent a named person, particular recipients or messages, contracts, advertising purchases, or an unlimited operating budget. New service pricing is not selected; the existing US$1,500 offer applies only to its original six-week AI-visibility scope. Track the broad competitive feature request honestly; an initial feature implementation is not complete market-wide parity.

The [competitive review](competitive-landscape.md) and [expansion implementation plan](campaign-expansion-plan.md) record scope, evidence and staged delivery. The previous country/budget hold no longer describes the current inputs.

### DEC-016 — Founder-selected product for the real promotion

The founder supplied `https://ai-calling-agent-snowy.vercel.app/` and instructed “Use this product.” Voice Concierge replaces the tentative Citemotive self-promotion subject. Campaign preparation may proceed for this product; do not assume this grants access to a particular social account, authorizes dialing third parties, establishes ownership of the linked repository, or verifies advertised call performance. Read-only live-site inspection and the resulting campaign materials are recorded in [Voice Concierge promotion](campaigns/voice-concierge-promotion/README.md). No promotion has yet been published; the original real-campaign demo objective remains incomplete.

### DEC-017 — Instagram publisher authorized; LinkedIn excluded

Founder: “Dont use my Linkedin. And here is the Insta Account you can use” with `https://www.instagram.com/todolucknow/?hl=en`. This authorizes using @todolucknow for the selected Voice Concierge promotion and explicitly excludes the founder's LinkedIn. Signed-in profile and composer identity were verified. Execute one organic feed post using factual product-interface creative; no profile changes, DMs, paid boosts or Facebook cross-post are included. See [exact Instagram copy and execution record](campaigns/voice-concierge-promotion/instagram-post.md). Save actual publication and performance evidence separately; do not infer them from this authorization.

### DEC-018 — Citemotive must execute the campaign, not the development assistant

Recorded 2026-09-24. Founder: “But this is done by you. It should have been done by citemotive”. The assistant had published directly through Instagram and manually inspected native insights. This is real external activity, but fails the product-execution requirement. Record it transparently; do not relabel an imported post as application execution or complete the goal from this evidence. No deletion or duplicate publication follows from the correction.

The next product milestone is a campaign operated through Citemotive: connected authorized account, durable brief/assets and review, backend publication, native receipt and provider-collected metrics with provenance. See [acceptance criteria](architecture/campaign-execution-acceptance.md). Routine implementation authority remains active; LinkedIn exclusion and spending boundaries remain unchanged. Account authorization in conversation does not substitute for a working product integration.

### DEC-019 — Social management/PR website direction and Postiz reference

The founder requested competitor/social-manager/PR-company research and a website update, supplying `https://github.com/gitroomhq/postiz-app` as a reference for earlier work. Review the upstream repository and public primary sources; revise website positioning and practical campaign entry points. This does not identify the founder's fork or authorize overwriting a separate project. Postiz is a candidate distribution provider, not a currently installed connector or a partner. Keep original Citemotive branding, preserve existing demos, distinguish ready/planned capabilities, and retain DEC-018's product-execution acceptance. See [research and implementation brief](postiz-and-pr-review.md).

### DEC-020 — Separate Postiz-based local prototype

Founder accepted the recommendation: “I will go with your recommendation”, following a proposal to start a separate local Postiz-based prototype while preserving the existing repository and explaining AGPL source availability. Clone upstream into sibling `citemotive-postiz/` and establish an isolated local baseline. Preserve licence and attribution. This supersedes API-adapter-first as the immediate evaluation path, not the historical research. No remote fork, source publication, production migration, paid service, new post or account grant is inferred. See `../../citemotive-postiz/docs/citemotive/README.md` for the new prototype's source revision, setup and delivery gates.

### DEC-021 — Public repository, noncommercial license, shared core with Agent Shelf first

Recorded 2026-12-06. Founder approved making `abhayraj-ai/citemotive` public (done 2026-12-05 after a secret scan of all files and history found only synthetic test values) and chose, when asked: **source-available noncommercial license** (PolyForm Noncommercial 1.0.0) and **"Shared core, Agent Shelf first"**. Build the shared pieces once (hosting, sign-in, AI-answer measurement); ship Agent Shelf's readiness scan as the first public product for product brands; keep the B2B pilot as a managed offer on the same platform. The founder also asked to launch the existing pilot and pivot to Agent Shelf ("yes for all 3"); this entry records how those were reconciled.

This authorizes implementation of the readiness scan, the measurement core and a launch plan. It does not authorize deployment, provider accounts, spending, API keys, outreach, payments or customer data; those remain gated in the [launch plan](launch-plan.md). The CAD 50/month planning ceiling (DEC-014) still applies. The Postiz prototype (DEC-020) is paused as out of scope for the Agent Shelf wedge, not deleted.
