# High-level architecture

Version: 0.1.

Status: **Architectural direction approved on 2026-09-23.** The founder replied “Approved” to the HLD v0.1 review. This approves the direction below, not implementation, final provider selection, spending, or deployment. See DEC-006 in the [decision log](../decision-log.md).

## Approved direction

AMEND-002, approved under DEC-013, modifies the single-deployable assumption for local prototyping: retain this web application/database and isolate audit execution in a narrowly scoped Node.js service. See the [amendment](audit-transport-proposal.md). Hosted implementation, provider selection, costs and activation remain gated; the diagram below preserves the original v0.1 baseline.

The approved architectural direction for the MVP is:

- One web application with public audit/inquiry pages and an authenticated operator workspace.
- A server-side audit service that performs bounded checks of public websites.
- Durable structured storage for reports, inquiries, pilot records, evidence, and approved changes.
- Operator-assisted research and observation collection in the first version.
- A managed Cloudflare-compatible runtime and SQL database, provisionally through Sites.

Exact routes, tables, roles, retention periods, request limits, and module design remain subject to their own design approvals.

## Proposed system structure

```mermaid
flowchart TD
    Visitor[Prospective customer] --> Public[Public audit and inquiry interface]
    Operator[Authorized operator] --> Workspace[Restricted operator workspace]
    Public --> API[Application API]
    Workspace --> Auth[Identity and server-side authorization]
    Auth --> API
    API --> Audit[Bounded website audit service]
    Audit --> Web[Public HTTPS websites]
    Audit --> Findings[Evidence and findings]
    Findings --> DB[(Structured database)]
    API --> DB
    Workspace --> Pilot[Pilot research, observations, and change records]
    Pilot --> DB
    DB --> Reports[Customer-safe audit and pilot reports]
    Reports --> Public
```

The diagram shows logical components, not separately deployed microservices. The proposed first version is a single deployable application with explicit internal boundaries.

## Components and responsibilities

| Component | Responsibility | Requirement coverage |
| --- | --- | --- |
| Public interface | Explain the offer, accept audit requests, render customer-safe reports, accept inquiries | FR-01 to FR-03 |
| Audit service | Validate destinations, fetch bounded public resources, evaluate documented checks, record evidence | FR-01, FR-02 |
| Application API | Validate inputs, enforce authorization and limits, coordinate persistence, return recoverable errors | FR-01 to FR-08 |
| Operator workspace | Qualify inquiries, manage pilot status, record research and observations, track approvals and changes | FR-04 to FR-07 |
| Reporting | Present technical findings and pilot evidence without overstating attribution or reach | FR-02, FR-08 |
| Identity layer | Authenticate operators and enforce an explicit operator allowlist on server requests | FR-04, AC-04 |
| Structured storage | Persist reports, inquiries, pilot records, observation metadata, and change history | AC-03, FR-03 to FR-08 |

## Proposed customer and data boundaries

The public audit requires no account. Its report contains observations about public website content, not customer contact details or operator notes.

Pilot evidence and customer details are confidential by default. Operator authorization must be checked on every protected server operation. Authentication alone is insufficient; signing in must not automatically grant operator privileges.

For initial customer report delivery, the proposed approach is revocable, unguessable access links limited to an explicitly customer-safe report projection. Internal notes, contact records, raw operator exports, and unrelated customer data must not be included. Whether confidential pilot reports additionally require customer authentication is an explicit decision for API/UX review.

Report sharing, link expiry, revocation, and retention must be specified in the database and API designs before implementation. A random report ID alone is not an adequate operator access-control strategy.

## Audit execution

Proposed first-version flow:

1. Validate a public HTTPS website and apply abuse controls.
2. Verify the destination is suitable for public-network access, including redirect targets.
3. Fetch a bounded set of resources, initially the homepage, robots.txt, and one discovered sitemap.
4. Run documented checks and save the observed evidence, timestamps, and check version.
5. Return a saved report identifier and render the report.

Use bounded synchronous processing for the small initial scan. If a target cannot be checked within the approved timeout or resource budget, return a recoverable failure or mark individual findings unknown. Do not invent successful observations.

A queue and background worker are a possible future change if observed processing time or traffic requires them. They are not part of this proposed first deployment.

The free audit does not run AI recommendation prompts, estimate market-wide query volume, or assign a purported AI ranking. Website-access permission, indexing eligibility, actual indexing, citation, recommendation, and conversion remain distinct concepts.

## Pilot workflow

The operator records the customer-agreed question set, collects and records observations with their provenance, proposes page improvements, records customer approval, and records publication dates. The customer's site remains an external system; the MVP does not automatically publish changes.

The operator records available referral and conversion data supplied through approved customer access or exports. Reports label missing data and attribution limitations. The first version does not require an automated analytics connector or an AI provider API key.

Email sending and payment processing are external integrations that require separate operational approval and configuration. An inquiry confirmation must only claim that the inquiry was saved; it must not claim an email was sent, a meeting booked, or payment accepted unless that operation actually succeeded.

## Stack and hosting options

| Option | Advantages for this MVP | Tradeoffs |
| --- | --- | --- |
| Sites with a Cloudflare-compatible React application and D1 | Existing exploratory scaffold; integrated publishing and managed storage; limited infrastructure administration | Platform-specific deployment and identity behavior; runtime limits; provider portability requires work |
| Conventional Next.js hosting with managed Postgres and an identity provider | Familiar ecosystem and more choice of integrations | More services, credentials, deployment configuration, and operating decisions |

**Provisional recommendation:** retain the existing React/TypeScript scaffold and evaluate Sites with D1 for the pilot release. This is a proposal, not a final provider decision or a claim that the current draft meets the PRD.

Store application source and database migrations in version control once repository setup is approved. Use separate development and production data. Store secrets outside source and public bundles. Verify how the selected provider supports backups, exports, restore, operator identity, and runtime diagnostics before launch approval.

## Reliability and security requirements

- Validate all server inputs and bound request sizes, resource downloads, redirects, processing time, and query counts.
- Prevent audit requests from reaching private, loopback, link-local, metadata, or other non-public destinations. Resolve DNS and redirect/rebinding behavior in LLD and verify it with meaningful adversarial tests.
- Rate-limit public operations and prevent duplicate inquiry creation on retried submissions.
- Escape untrusted website and user content; never execute retrieved scripts or render raw HTML as trusted UI.
- Enforce server-side operator authorization and prevent exposure of customer data through report routes, exports, errors, or logs.
- Preserve useful distinctions between a failed check, missing content, and content that was not examined.
- Make migrations reviewable and define a backup/restore procedure before production use.
- Keep raw contact data out of routine logs. Specify retention, access-link lifecycle, and deletion handling in later design gates.

These are design requirements, not verified claims about the current draft.

## Operating-cost model

No spending budget or paid service activation is approved. Provider rates, plan allowances, and a concrete estimate must be verified and presented before selecting a paid plan or launching.

Cost drivers:

| Cost area | Quantity to estimate |
| --- | --- |
| Hosting/runtime | Application requests, CPU/runtime usage, bandwidth |
| Database | Storage, reads, writes, backups/exports |
| Website auditing | Scans per month × bounded requests and processing per scan |
| Observation collection | Number of questions × selected platforms × repeats × observation rounds |
| Provider usage, if added | Billable model/search calls and tokens under an approved integration |
| Communications | Transactional messages and any approved mailbox plan |
| Payments, if enabled | Transaction fees under an approved provider and settlement currency |
| Pilot fulfillment | Research, implementation, review, reporting, and customer communication hours |

For example, 25 questions × 2 platforms × 3 repeats × 6 observation rounds would produce 900 observations per customer. This is an illustrative workload calculation, not an approved cadence, claim of independent samples, or API-cost estimate. The cadence and collection method need approval and a realistic labor estimate.

Pilot contribution should be evaluated as US$1,500 less direct delivery labor, allocated infrastructure/provider costs, and payment costs. Founder labor must be recorded even before a labor rate is finalized.

## Approval boundary and remaining decisions

The single-application structure, bounded synchronous audits, operator-assisted collection, and provisional hosting direction are approved. Approval does not ratify existing exploratory code.

1. Confirm the final provider and its operational capabilities; the provisional Sites/D1 direction does not authorize activation or purchase.
2. Customer report access is specified in API base v0.1 plus approved AMEND-001 (effective v0.2); identity-provider integration and actual runtime capability remain to be verified.
3. API/database/LLD base designs, UX v0.1, and AMEND-001 are approved; implementation/verification is now active under DEC-012.
4. Approve a cost envelope separately once verified pricing and the expected workload are available.

## Existing draft versus required work

The current local scaffold contains a homepage, partial audit/inquiry handlers, and a draft schema. The design baseline now includes approved UX and AMEND-001. The operator workspace, complete pilot workflow, report lifecycle, implementation of authorization/API/database contracts and refreshable access, and complete acceptance verification remain outstanding. Existing code may be revised or replaced only after the appropriate implementation approval.
