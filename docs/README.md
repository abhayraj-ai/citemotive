# Citemotive planning and approval record

These documents are the reference for Citemotive's business, product, and technical plans. They capture the decisions made in this task and distinguish approvals from proposals.

Last updated: 2026-09-24. DEC-015 authorizes autonomous competitor research and marketing/PR implementation. Toronto, Ontario and a CAD 50/month infrastructure planning ceiling are confirmed. Entity status, customer-facing sender and production operations remain unresolved; do not infer them from auto-approval.

## Documents

| Document | Purpose | Current status |
| --- | --- | --- |
| [Approval process](approval-process.md) | Required approval gates and rules for changes | Required by the founder |
| [Decision log](decision-log.md) | Approval evidence, history, and outstanding decisions | Maintained record |
| [Voice Concierge promotion](campaigns/voice-concierge-promotion/README.md) | Founder-selected product, creative and external publication evidence | Manually published outside Citemotive; not a product demo; connected execution incomplete |
| [Product-executed campaign acceptance](architecture/campaign-execution-acceptance.md) | Founder correction, execution boundaries and completion criteria | Governing acceptance; implementation and live product execution remain incomplete |
| [Earlier Citemotive promotion draft](campaigns/citemotive-first-promotion/README.md) | Earlier self-promotion assets and evidence plan | Superseded by founder-selected Voice Concierge; retained as history, never published |
| [Competitive landscape](competitive-landscape.md) | Official-source review of 14 competitors, differentiation hypotheses and feature backlog | Research baseline; not exhaustive parity or proven buyer demand |
| [Postiz and PR review](postiz-and-pr-review.md) | Focused competitor update, upstream Postiz evaluation and website implementation plan | Product-led social/PR direction; adapter-first recommendation superseded by DEC-020 |
| [Separate Postiz prototype](../../citemotive-postiz/docs/citemotive/README.md) | Local source clone, isolated stack, licence and delivery gates | Upstream baseline running locally under DEC-020; Citemotive custom features and connected execution still pending |
| [Campaign expansion plan](campaign-expansion-plan.md) | Broader product scope, staged implementation and first-slice HLD/API/DB/LLD/UX | Active under DEC-015; working temporary planning tool, connected execution pending |
| [Campaign website evidence](implementation/campaign-website.md) | New website routes, campaign workpad and verification | Current implementation milestone; not a production launch |
| [Business plan](business-plan.md) | Target customer, positioning, offer, price, and validation goal | Business scope approved |
| [Product requirements](product-requirements.md) | MVP scope, journeys, and acceptance criteria | Approved v0.1 |
| [High-level architecture](architecture/hld.md) | Components, boundaries, provisional hosting, and operating-cost model | Architectural direction approved v0.1; provider/cost decisions pending |
| [Audit transport amendment](architecture/audit-transport-proposal.md) | AMEND-002: isolated audit execution while preserving app/database | Architecture/local prototype approved (DEC-013); no hosting/spend/customer scans authorized |
| [Audit transport foundation](implementation/audit-transport-foundation.md) | Conservative destination policy and pinned HTTPS request options | Initial unit-tested foundation; followed by bounded transport |
| [Bounded audit transport](implementation/bounded-audit-transport.md) | Owned DNS, pinned TLS options, redirects, body/decompression limits and cancellation | Controlled local 120-test milestone; followed by collected demonstration; hosted acceptance incomplete |
| [Collected audit demonstration](implementation/collected-audit-demo.md) | Three-role collector, terminable analysis workers, provenance and computed before/after evidence | Controlled collection reproduces 1/11 → 11/11; 133-test suite passes; service/app/host integration incomplete |
| [Local audit-execution protocol](architecture/audit-execution-protocol.md) | Signed requests, expiry, replay/workload admission and bounded result validation | Local handler/storage prototype; followed by HTTP/client verification; app reconciliation and hosted acceptance pending |
| [Local HTTP adapter and client](implementation/audit-http-client.md) | Localhost ingress, Web Crypto client, Worker compatibility and controlled collector integration | 167-test suite passes; public creation stays disabled; app reconciliation and hosting incomplete |
| [Application execution recovery](architecture/audit-execution-recovery.md) | Durable prepared/dispatched/result checkpoints, fenced recovery and no hidden rescans | Local coordinator verified; 179-test suite passes; final creation/report integration and hosting incomplete |
| [Collected audit creation](implementation/collected-audit-creation.md) | Actual controlled collection, checkpointed atomic save, per-resource evidence and inquiry association | 189-test suite passes; local before/after 1/11 → 11/11; browser creation demo and hosted activation remain incomplete |
| [Website audit journey](implementation/website-audit-journey.md) | Local website demo: create, save, reopen and attach a fictional inquiry; exact retry after reload | Browser-verified on desktop/mobile; 195 tests pass; normal customer endpoints and hosted activation remain disabled |
| [Connected pilot rehearsal](implementation/pilot-journey.md) | Same saved inquiry through 25-question delivery, six weekly reports, final report and revoked customer access | Connected service/D1 rehearsal verified; 175 synthetic observations; followed by the browser handoff below |
| [Connected browser demo](implementation/connected-browser-demo.md) | Website inquiry to the same operator workspace, pilot activation, initial report and revoked customer access | Browser-verified local handoff; 198 tests pass; broader delivery browser/hosted acceptance remain |
| [Browser delivery evidence](implementation/browser-delivery-evidence.md) | Saved observation, approved change/publication record, unknown outcome and customer report | Local form-handler/persistence/customer-access checks; automation limitations recorded; no real outcomes |
| [API design](architecture/api-design.md) | Public and operator contracts, access controls, report sharing, errors, and limits | Approved base v0.1 + AMEND-001; effective v0.2 |
| [OpenAPI contract](architecture/openapi.json) / [verification](implementation/api-contract.md) | Machine-readable current service contract and runtime parity checks | 29 operations documented; production disabled and live audit creation distinguished |
| [Database design](architecture/database-design.md) | Entities, relationships, constraints, privacy, retention, migrations, and recovery | Approved base v0.1 + AMEND-001; effective v0.2 |
| [Low-level design](architecture/lld.md) | Modules, processing flows, security controls, atomic writes, recovery, and verification gates | Approved base v0.1 + AMEND-001; effective v0.2 |
| [UX design](ux-design.md) | Customer/operator journeys, screens, states, content, and accessibility | Approved v0.1 |
| [Report-access amendment](architecture/report-access-amendment.md) | API/DB/LLD change for refreshable confidential reports | AMEND-001 v0.1 approved |
| [Implementation and verification plan](implementation-plan.md) | Local build scope, milestones, tests, acceptance, and launch exclusions | Approved; in progress under DEC-012 |
| [Implementation evidence](implementation/baseline.md) | Actual checks, demo evidence, capability gaps | Maintained as work runs |
| [Operator workflow evidence](implementation/operator-workflow.md) | Pilot lifecycle, access controls, schema and tests | First operator slice verified locally; hosted identity and full delivery incomplete |
| [Delivery evidence](implementation/delivery-evidence.md) | Observations, revision approvals, publication records, outcomes and synthetic browser harness | Local service/UI slice verified; reporting and hosted readiness remain incomplete |
| [Report snapshots](implementation/report-snapshots.md) | Immutable projections, metric calculations, operator review and public fictional walkthrough | Locally verified; see subsequent selector, access and recovery evidence |
| [Report source availability](implementation/report-source-availability.md) | Current private evidence status without changing saved customer reports | Local service tests and sampled browser refresh verified |
| [Report builder and reconciliation](implementation/report-builder-reconciliation.md) | Historical/audit selectors, preserved drafts and exact retries after uncertain saves | Local service/browser verification; broader acceptance pending |
| [Confidential report access](implementation/confidential-report-access.md) | Reviewed links, revocation, scoped cookie sessions and customer refresh | Local service/browser slice verified; hosted access and full adversarial acceptance pending |
| [Retention and maintenance](implementation/retention-maintenance.md) | Read-time expiry, payload purge and bounded synthetic cleanup | Locally tested; see scoped erasure/recovery for follow-up work |
| [Scoped erasure and recovery](implementation/scoped-erasure-recovery.md) | Pilot/inquiry erasure and separate-ledger logical restore rehearsal | Synthetic service tests; provider backup integration and recovery release checks pending |
| [Local recovery coordinator](implementation/recovery-coordinator.md) | Restartable erasure replay, historical children, expiry cleanup and local acceptance checks | 87-test suite passes; no production restore or traffic-release authority |
| [Go-to-market plan](go-to-market.md) | Customer discovery, pilot sales, and measurement | Preparation active; concrete sender/recipient and commercial inputs unresolved |
| [Sales and launch review pack](sales-launch-review.md) | Draft offer, fictional demo script, discovery worksheet, message templates and next approval gate | Internal draft v0.1; invite-only demo-review direction proposed, no external actions approved |
| [Launch readiness and hosting brief](launch-readiness.md) | Verified unpublished state, candidate audit hosting, indicative costs and founder inputs | Toronto and CAD 50/month confirmed; entity, billing and hosted operational acceptance unresolved |
| [Marketing/PR direction discussion](marketing-pr-direction.md) | Customer value, product/company versus public-figure campaigns and proposed first experiment | Original rationale retained; broader implementation now authorized under DEC-015 |
| [Pilot operating playbook](pilot-operations.md) | Qualification, delivery sequence, approval/report templates | Internal preparation; no customer engagement started |
| [Technical check catalog](implementation/check-catalog.md) | Actual checker behavior and limitations | Synthetic-demo implementation documented |
| [Saved public audit journey](implementation/saved-public-audits.md) | Saved-result retrieval, public projection and audit-to-inquiry handoff | Locally verified with synthetic records; live creation and production reads remain disabled |
| [Audit creation rehearsal](implementation/audit-creation-rehearsal.md) | Input validation, allowances, scanner deadline, atomic persistence and retry lifecycle | Internal synthetic service only; public creation route remains unavailable |

HLD direction, API/database/LLD base designs, UX v0.1, and AMEND-001 have their own approvals. Implementation is now authorized under DEC-012, including autonomous execution and website demos. Effective technical design v0.2 means base v0.1 plus the explicitly approved amendment. Operational readiness must still be verified before live customer use.

## Current project state

- Working brand: **Citemotive**, explicitly approved. This is not a claim of company incorporation, trademark clearance, or domain ownership.
- Application repository: the parent of this `docs/` folder, named `answertrail/`. The directory name predates the selected brand; it does not designate a separate product.
- A local frontend, partial audit/inquiry API code, and draft database schema were created before the founder required explicit approval gates. They are exploratory work, not ratified by the HLD approval or verified as an MVP.
- A private, unpublished Sites project was registered. Latest read on 2026-09-24 confirms version 0, owner-only access, no groups/external visitors and no live URL. DEC-015 permits continuing the build autonomously; production readiness and billing still require verification before activation.
- No customer outreach, payment collection, domain purchase, or paid advertising has been performed in this task.
- Application implementation is active. The synthetic technical demo is available locally; this is not a complete MVP or proof of increased customer reach.
- Neither directory was a Git repository at documentation creation. Opening the existing Sites source initialized Git inside `answertrail/`. All plans were moved into this repository's `docs/` folder, with a navigation pointer at the workspace root. The initial local commit records the application and its plans.

## Maintenance

Record future plans in this folder before requesting approval. Each proposal must identify its status and scope. When the founder approves a specific version, update its status and the decision log together. Do not retroactively treat earlier code, a draft, or silence as approval.

Changes to approved requirements must identify affected decisions. DEC-015 now delegates routine research, design and implementation decisions for the expanded scope; earlier approval gates are historical where superseded. Keep technical decisions, business commitments, customer/account authorization, external actions and spending boundaries distinct. Do not ask for repeat permission for already delegated work.
