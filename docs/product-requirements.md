# Product requirements

Version: 0.1.

Status: Approved by the founder on 2026-09-23. This document faithfully records the proposal approved in DEC-004; it does not approve an implementation or architecture.

## Expanded requirements — DEC-015, September 24, 2026

The founder now delegates research/design/implementation of broader marketing and PR capability. The original requirements below remain the AI-discovery module. Earlier exclusions on broad campaign content and repeated scope approval are superseded by this expansion, not silently treated as already implemented.

| ID | Expanded capability | Acceptance / current boundary |
| --- | --- | --- |
| FR-09 | Product and authorized personal-brand campaign brief | Audience, factual inputs, source/permission notes, goal, tone, CTA and HTTPS destination validated |
| FR-10 | Editable channel draft pack | LinkedIn/Instagram/email/PR templates use the supplied brief; clearly labeled templates, not AI research |
| FR-11 | Editorial agenda and review | Planned dates are not scheduled posts; edits invalidate self-review; replacement requires confirmation |
| FR-12 | Portable handoff | Markdown/JSON downloads include current copy, source notes, links, dates and limitations; temporary state is clearly disclosed |
| FR-13 | Durable client workspaces and approvals | Future authenticated organization isolation, persisted assets and exact-revision approvals; not satisfied by the temporary workpad |
| FR-14 | Authorized distribution and measurement | Future official connectors with customer authority, bounded costs, failure recovery and sourced outcomes; no publication or measurement inferred from a draft |

Detailed staged HLD/API/DB/LLD/UX: [campaign expansion plan](campaign-expansion-plan.md). Competitor feature families remain tracked in the [competitive backlog](competitive-landscape.md). The current website is not a claim of full enterprise-suite parity or production launch.

## Objective

Help a software company answer:

1. Can discovery systems understand our product?
2. What should we improve?
3. Did those improvements produce useful results?

The MVP supports a free website audit and the US$1,500 managed pilot.

## Users

- A prospective customer researching product discovery problems.
- A pilot customer reviewing recommendations, approving changes, and receiving results.
- An authorized operator qualifying inquiries and delivering the pilot.

These roles describe user needs; technical identity and authorization rules must be approved in the architecture, API, and database designs.

## Functional requirements

| ID | Capability | Approved requirement |
| --- | --- | --- |
| FR-01 | Free website audit | Accept a public website without account creation. Check crawler access, indexing signals, readable content, structure, and links to buyer information. |
| FR-02 | Evidence-based report | Present each finding, supporting evidence, limitations, and recommended action. Distinguish technical readiness from measured AI visibility. |
| FR-03 | Pilot inquiry | Collect contact information, website, acquisition challenge, and consent to discuss the request. Confirm successful submission. |
| FR-04 | Operator inbox | Restrict access to inquiries, qualification notes, and customer status. |
| FR-05 | Buyer-question research | Agree on 25 relevant questions for each pilot, using customer input and product research. |
| FR-06 | Visibility observations | Record question, platform, date, market, response, citations, and whether the product was recommended. Initial collection may be operator-assisted. |
| FR-07 | Improvement tracking | Record up to three proposed page improvements, customer approval, publication date, and subsequent observations. |
| FR-08 | Outcome reporting | Produce weekly evidence logs and a final report separating visibility, referral traffic, and qualified leads. Explicitly show unavailable measurements. |

## Customer journey

1. Enter a website and receive a technical audit.
2. Review findings and request a pilot discussion.
3. Agree on scope, access, payment, and start date.
4. Approve proposed page changes.
5. Receive weekly updates and the six-week outcome report.

This journey does not require automated checkout, email delivery, CMS publishing, or a customer login in the first release. The precise interaction design is subject to the UX gate.

## Exclusions

The approved first release excludes:

- Automated publishing to customer websites.
- Automatic renewals.
- Broad content generation.
- A full self-service analytics suite.

Additional scope requires approval. In particular, operator-assisted observation collection is permitted; fully automated multi-platform monitoring is not an implied requirement.

## Acceptance criteria

| ID | Acceptance criterion | Relevant requirements |
| --- | --- | --- |
| AC-01 | Every audit finding is supported by an actual check; inaccessible information is marked unknown. | FR-01, FR-02 |
| AC-02 | Technical audit results never imply that ChatGPT or another platform recommended the product. | FR-02, FR-06 |
| AC-03 | Reports remain accessible after refresh; inquiries are durably saved. | FR-02, FR-03 |
| AC-04 | Customer contact details and internal notes are protected from public access. | FR-03, FR-04 |
| AC-05 | Failed submissions preserve the visitor's input and provide a useful recovery message. | FR-01, FR-03 |
| AC-06 | Pilot reports distinguish observations from conclusions and do not claim causation from a simple before/after comparison. | FR-06, FR-08 |
| AC-07 | Primary flows work on mobile and desktop with keyboard-accessible controls. | FR-01 through FR-08 as exposed in the interface |

## Success criteria

Business validation remains two paying pilots. Product success means delivering the agreed work, providing credible evidence, and measuring the effort needed to serve each customer.

## Design work still required

HLD direction (DEC-006), API/database/LLD base designs (DEC-007/008/009), UX v0.1 (DEC-010), and AMEND-001 v0.1 (DEC-011) are approved. The implementation plan is active under DEC-012; provider/cost decisions and launch readiness remain unresolved. Current code is not the specification. The approved [report-access amendment](architecture/report-access-amendment.md) resolves the refresh design for AC-03; its implementation still needs verification and the requirement is not waived.
