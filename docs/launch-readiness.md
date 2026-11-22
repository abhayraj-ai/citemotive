# Launch readiness and hosting decision brief

Version: 0.1. Researched: 2026-09-23.

**Current update, 2026-09-24 (DEC-015):** the founder is in Toronto, Ontario, Canada and has authorized autonomous research/design/implementation of broader marketing/PR capabilities. The infrastructure planning ceiling is CAD 50/month. Entity status and business reply/sending email are still unknown. The earlier hold language below is historical, not a request to reapprove routine development. Live audit/customer-account activation still requires actual operational verification. Latest Sites read confirms version 0, no live URL, one allowed owner, no groups/editors/external visitors. No provider bill or hosted acceptance is established.

Status: **Proposal, not deployment or spending approval.** Prepared under DEC-012. DEC-013 still limits audit execution to local controlled testing. No provider, region, account, budget, recipient or commercial commitment is selected by this document.

## Outcome and recommendation

The connected fictional website demo works locally. It is not evidence of customer demand, increased reach, or production readiness. Keep it available for founder review while resolving the operating identity and infrastructure budget. For the eventual audit service, evaluate one paid Render Node service with persistent storage as a candidate; retain the existing Sites application/D1 direction unless its operational requirements cannot be verified. This is an engineering inference from documented capabilities, not a completed provider selection or assurance that the workload is permitted.

An external fictional-demo review and a live customer pilot are separate releases. The [sales review proposal](sales-launch-review.md) remains pending. Do not provision an audit service merely to show the existing fictional examples.

## Verified state

| Area | Evidence | Limitation |
| --- | --- | --- |
| Local workflow | [Connected browser demo](implementation/connected-browser-demo.md): inquiry, pilot setup, initial report, refresh and revocation; latest recorded suite has 198 passing tests | Synthetic data and local identity; no customer outcomes |
| Full delivery rehearsal | [Pilot rehearsal](implementation/pilot-journey.md): 25 questions, six weeks of synthetic evidence and reports | Service/database test, not six weeks of customer delivery |
| Sites registration | Read-only `get_site` and `list_site_versions` on 2026-09-23: version 0, no versions, no live/preview URL, access mode `custom`, zero external visitors | Registration is not publication; `custom` alone does not prove an owner-only allowlist |
| App operations | Local identity, persistence, erasure/recovery and access tests exist | Hosted identity, backup/restore, retention operation, data location and billing entitlement still unverified |
| Audit service | Local signed-request, bounded transport and durable admission implementation | HTTP server binds loopback; handler and store reject environments other than `isolated-local` |
| Business | Working brand and US$1,500 six-week pilot scope approved | No contracting entity, sender, payment setup, customers or real reach evidence established |

The hosting skill was used only to inspect publication/access status. No deployment, access-list change, invitation, credential request or provider activation was performed.

## Candidate audit hosting and costs

Render lists a 512 MB / 0.5 CPU service at US$7/month and persistent disks at US$0.25/GB/month. A hypothetical 1 GB disk therefore gives a **US$7.25/month service-and-disk subtotal**, before other charges. Hobby workspace is listed at US$0/month; Pro at US$25/month, making that same subtotal US$32.25 with Pro. Workspace suitability is not decided. Prices are a dated planning reference, not a quote or approved ceiling. [Render pricing](https://render.com/pricing).

Total operating cost must also include Sites entitlement/usage, network usage, backups, monitoring, domain/email and any taxes or payment fees. These amounts are unresolved; do not present US$7.25 as the cost of running Citemotive. The smallest service has not been load-tested for this workload. Scan limits do not cap all infrastructure charges, and an enforceable provider-wide spend cap has not been verified.

Persistent disks require a paid service, preserve only their mount path, allow one attached service instance, and prevent zero-downtime deploys. Render documents daily snapshots but warns against using disk restores for custom-database recovery. **Design implication:** keeping the current SQLite admission ledger needs a database-aware backup/recovery procedure and replay-safety checks, not merely a disk snapshot. [Render disks](https://render.com/docs/disks).

Render lists Oregon, Ohio, Virginia, Frankfurt and Singapore; no Canadian region is listed. Existing service regions cannot be changed in place. Operating country, target market and data-location requirements must be supplied before selecting a region; the founder's computer timezone is not a business-location decision. [Render regions](https://render.com/docs/regions).

Render supports Node and container web services, which receive a public URL and must bind to `0.0.0.0` on the configured port. A private service is a different option, not a verified private connection from Sites. **Design implication:** a hosted adapter would need authenticated internet ingress and reviewed deployment controls; changing the local server's bind address alone is insufficient. [Render web services](https://render.com/docs/web-services).

Alternatives: remain local with no new provider cost; or investigate another conventional Node host if region, budget or controls rule out this candidate. Moving the complete app/database is a larger architecture change and is not proposed here.

## Approval packet required before provisioning

Prepare one concrete, versioned packet once the founder supplies the planning inputs:

1. **Identity and data:** operating country, contracting entity/person, intended customer countries, privacy contact and any residency constraints. Do not assume incorporation or offer jurisdiction-specific legal conclusions without review.
2. **Provider and money:** exact account owner, workspace/service plan, region, storage, dated charge breakdown, monthly ceiling/currency, usage controls, alert recipient and shutdown procedure. Distinguish a planning budget from authorization to incur charges.
3. **Release scope:** named audience, exact artifact/version, approved access list and whether the release is fictional-demo-only or a controlled hosted technical test. Neither enables live customer scans/intake by implication.
4. **Hosted adapter design:** supported patched runtime, ingress limits/authentication, secret rotation, health checks, process isolation, durable replay/quota storage, redacted logs, shutdown behavior and recovery. Preserve the existing local-only safety guard; review a separate hosted adapter before implementing it.
5. **Acceptance and rollback:** controlled authorized targets only; verify DNS/address pinning, TLS, cancellation, resource limits, restart/replay behavior, app reconciliation, browser identity/report cookies, actual backup/restore and access revocation. Disable traffic on failure; preserve state needed to avoid duplicate execution. Confirm provider acceptable-use terms for this workload before any hosted probes.
6. **Commercial release:** final privacy/terms/copy, approved sender and exact outreach recipients/messages, payment/tax arrangements and fulfillment dates. No acceptance of engagements before these are settled.

The application database and audit ledger have different purposes and recovery requirements. Do not copy a restored ledger into service or reopen traffic without checking replay and in-flight execution safety. Do not treat local erasure rehearsals as verified hosted backups.

## Founder inputs needed next

- Operating location: **Toronto, Ontario, Canada**, supplied 2026-09-24 (DEC-014/015). Business/entity registration status remains unknown; do not infer a corporation from the brand name.
- Infrastructure planning ceiling: **CAD 50/month**, supplied 2026-09-24. This is not permission to spend. No complete provider bill within that ceiling has been established.
- Product direction: founder is considering a broader marketing/PR agent. Review [the direction proposal](marketing-pr-direction.md) before selecting integrations or sizing the new scope.

The customer-facing email remains unchosen; it will be needed before sending or collecting real inquiries. Recipient selection, provider activation and payments remain separate gates. No new approval has been inferred from preparing this brief.

## Verification of this change

Documentation and read-only research only. No application code, schema, runtime configuration, readiness flag or remote resource changed. Prices and provider capabilities must be rechecked before approval/activation. Cross-reference checks accompany this document; the 198-test result above is the prior implementation milestone, not a new test run for this documentation change.

## Historical execution hold — 2026-09-24

The operating-country/entity and infrastructure-budget questions remain unanswered across the launch-readiness turn, the subsequent browser-delivery verification and the current continuation. Local delivery verification made additional progress while these inputs were pending; its results and limitations are recorded in [browser delivery evidence](implementation/browser-delivery-evidence.md).

The current decision log still contains no deployment/spend/launch approval. Source inspection confirms public audit creation remains unavailable and real inquiry intake remains gated on verified operational configuration. The overall objective is not complete: no hosted acceptance, real engagement, payment or customer reach improvement has been established. Remaining local verification gaps are not silently waived.

Autonomous continuation is now blocked on founder direction for the next operational milestone. Resume by supplying operating country and entity status, plus a monthly infrastructure planning budget and currency. Then prepare the concrete provider/region/cost/acceptance packet for approval; do not interpret those inputs alone as authorization to deploy, incur charges, contact prospects or accept engagements. Existing fictional demo records and source files are preserved.

Update after founder response: country and budget have been supplied as recorded above. Do not repeat those questions. Entity status is unconfirmed and a broader product direction is being discussed. This historical hold is not evidence that the newly supplied information is still missing; deployment and external actions remain separately gated.
