# AMEND-002 proposal: isolated audit execution

Version 0.1. Prepared 2026-09-23 (America/Toronto).

**Status: architecture and local-only prototype approved (DEC-013).** The founder replied “yes” to the scoped prototype approval request on 2026-09-23. Implementation is incremental, not production-ready. This approval does not authorize infrastructure, costs, scanning customer sites or launch.

## Decision requested

Approve retaining the current Sites-compatible application and D1 model while developing an isolated Node.js audit-execution service, initially as a local-only prototype with controlled synthetic targets. This changes the HLD's single-deployable assumption to one customer-facing application plus a narrowly scoped, authenticated audit service.

Approval would authorize the local prototype, its internal contract and adapter work, controlled TLS/network tests, and documentation. It would **not** choose or activate a hosting provider, change the existing site registration, purchase a plan, create remote resources, enable public scans or weaken the existing safety gate. Provider, region, runtime version, network controls, complete internal protocol review and explicit operating budget would precede any deployment proposal.

## Evidence behind the decision

The current `lib/safe-fetch.ts` separately queries DNS and then calls ordinary hostname `fetch`. The checked answer is not bound to the later connection. All current live-audit routes remain unavailable, so this exploratory implementation is not a verified production path.

The installed Sites-building capability guidance states that hosted Sites do not support raw TCP sockets and directs external communication through HTTP APIs. Generic Cloudflare Workers capabilities must not be assumed available inside Sites.

Cloudflare documents `resolveOverride` as a hostname override with same-zone restrictions. It is not an arbitrary-customer-host address-pinning facility. Its documented restrictions do not supply the approved transport guarantee for this application. [Cloudflare Request documentation](https://developers.cloudflare.com/workers/runtime-apis/request/).

Cloudflare separately documents TCP-socket restrictions, including denied private addresses. Those socket guarantees are not proof of equivalent behavior for Sites `fetch`; the TCP API is also outside the stated Sites capability boundary. [Cloudflare TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/).

Node documents custom connection lookup and HTTPS/TLS connection options, which provide building blocks for binding a connection to an already checked address while preserving hostname verification. **Inference:** a separately hosted Node service is a plausible implementation path, not an established safe transport. Exact behavior still needs controlled tests and host verification. [Node networking](https://nodejs.org/api/net.html), [Node HTTPS](https://nodejs.org/api/https.html).

No public customer scans, rebinding probes against third-party infrastructure, hosted test deployment or provider purchase was performed in this investigation. Documentation review is not a runtime security certification.

## Options and recommendation

| Option | Effect | Tradeoff |
| --- | --- | --- |
| Isolated audit service — recommended | Preserve the app, database and operator/report implementation; move only bounded public-website collection/checking behind a restricted service boundary | Adds a deployment, service authentication, network monitoring and eventual operating cost |
| Move the complete app to a conventional Node host | Keep audit execution within one runtime | Requires a broader host/database/identity adaptation and repeated operational verification |
| Keep live audits disabled | Existing fictional demos remain usable | Does not fulfill the approved public-audit product requirement; not a substitute for completion |

The founder selected the isolated-service direction for local prototyping through DEC-013. A documented equivalent safe-egress capability on the current host could supersede this direction through a separately reviewed decision.

## Proposed boundary

The existing application keeps public validation, quotas, audit request reservations, database writes, saved-report reads and inquiry association. It sends only a validated public website origin, a correlation identifier and a bounded execution deadline to the audit service. It does not send contacts, inquiry challenges, pilot evidence, operator identity, report capabilities or database credentials.

The audit service owns only public resource collection and deterministic technical checks. It returns a versioned, bounded allowlisted finding result and explicit limitations; it does not persist customer records. The app verifies the result and commits it with its retry receipt. The service receives no authority to write the app database, send messages, charge money, collect AI observations or publish website changes.

Only the application may call the service. It must not become a public URL-fetch proxy or accept user-selected methods, request bodies, headers, cookies, credentials, callback URLs or transport options. Authentication must cover the request body and deadline; replay and aggregate workload control must remain effective across instances. The service enforces its own maximums, independent of caller-supplied values.

This is an architecture proposal, not the final internal HTTP schema/authentication specification. Those details must be documented and reviewed with the prototype evidence before a hosted integration can be approved. The public API's approved scope, response privacy, quotas, retention and idempotency guarantees remain unchanged.

## Required prototype evidence

1. Inspect all returned IPv4/IPv6 answers; reject missing, malformed or mixed public/non-public results. Cover special-use, loopback, private, link-local/metadata, mapped/encoded and reserved forms using a maintained address-policy source.
2. Connect only to the checked address; preserve original Host/SNI and normal certificate/hostname validation. Demonstrate that a changed later DNS answer cannot select a new unchecked destination. No ambient proxy or pooled connection may bypass the policy.
3. Revalidate every manual redirect, retain HTTPS-only behavior and the approved three-hop limit. Never forward service authentication to the destination.
4. Enforce the approved 20-second scan deadline, five-second request cap, 1 MiB decoded/resource and 3 MiB decoded/scan limits. Bound compression, header parsing and resource cleanup; abort sockets and parsing on cancellation/deadline/limit.
5. Fetch only the homepage, final-origin robots file and one eligible sitemap. No script execution, external XML entities, sitemap recursion or crawling linked pages.
6. Demonstrate complete, partial and unavailable results from controlled fixtures; do not translate missing evidence into invented passes or visibility/reach claims.
7. Keep test certificates and loopback-target exceptions inside the disposable test harness; reject those exceptions in a production configuration. Never disable system TLS validation or modify the operating system trust store.
8. Verify authentication, expired/replayed requests, concurrent limits, service failure, response truncation, redacted diagnostics and failed-result persistence handling. No automatic retry may multiply paid/network work outside the approved request budget.

## Hosted gate remains separate

Before deployment, present the concrete provider/region/runtime, recurring and usage-based charges, enforced spending/usage controls, credential rotation, replay/quota storage, destination/network-policy evidence, request/log retention, access restrictions and incident shutdown procedure. Also prove that the host permits this bounded audit workload and preserves the tested TLS/DNS behavior.

Adding a second service creates operational responsibilities; it is not assumed free. The current 100-scans/day limit and 20-second deadline are workload bounds, not a monthly price cap. No price or provider is approved by this document.

## Current state and next action

The local prototype is approved; hosted execution is not. See [transport foundation evidence](../implementation/audit-transport-foundation.md) and subsequent [bounded transport/DNS/TLS evidence](../implementation/bounded-audit-transport.md) for implementation, tests and remaining gates. Existing live-audit routes stay disabled; the app/database, public API JSON and hosting configuration remain unchanged by these transport-only slices.
