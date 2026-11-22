# Isolated audit transport: first local foundation

Updated 2026-09-23 (America/Toronto). Authorized by [DEC-013](../decision-log.md) and [AMEND-002](../architecture/audit-transport-proposal.md). This is an incomplete local prototype, not an operational service or a production security certification.

This document preserves the initial options-only milestone. Subsequent [bounded transport and local DNS/TLS evidence](bounded-audit-transport.md) implements resolution, dispatch, redirects, streaming limits and cancellation; its 120-test regression result supersedes the 110-test snapshot below. Service/collector/host acceptance remains incomplete.

## Scope implemented

- `services/audit-executor/destination-policy.mjs` validates HTTPS destination syntax and every supplied DNS answer. Empty, oversized, malformed, family-mismatched or mixed public/private answer sets are refused. A maximum of 32 answers is accepted. Address selection copies primitives into an immutable plan.
- IPv4 special-purpose, multicast and reserved ranges are rejected. IPv6 is restricted to `2000::/3`, excluding special assignments inside that range. Mapped, translation, transition, scoped, loopback, private, documentation and malformed forms are refused. No test-only address exceptions exist in these modules.
- `services/audit-executor/pinned-request.mjs` constructs fixed GET options: the lookup callback returns only the copied checked address, original hostname is retained for Host/SNI/certificate verification, and family fallback is disabled. No caller-selected credentials, cookies, headers or TLS settings are accepted.
- Each options object owns a fresh non-keepalive HTTPS agent with no TLS-session cache and an empty proxy environment. Header parsing is capped at 16 KiB; identity encoding is requested. These settings are not a substitute for the future dispatcher's enforcement and cleanup.

No resolver, socket dispatch, redirect handler, body reader, HTTP service, remote adapter or runtime flag was added. Nothing imports these modules from the application. No actual DNS queries or website requests occur in the new tests. Existing live-audit routes still return 503; the fictional demo and existing database are unchanged.

## Source and policy maintenance

The reviewed sources are the IANA [IPv4 special-purpose registry](https://www.iana.org/assignments/iana-ipv4-special-registry) and [IPv6 special-purpose registry](https://www.iana.org/assignments/iana-ipv6-special-registry), both showing a 2025-10-09 update when checked on 2026-09-23. This implementation conservatively rejects the listed special assignments even where globally reachable exceptions exist. It favors refusing some legitimate destinations over accepting special-purpose infrastructure. These are address-classification rules, not proof of routability or of a hosting provider's network isolation.

Node's [HTTPS documentation](https://nodejs.org/api/https.html) describes agent and TLS options; its [network documentation](https://nodejs.org/api/net.html) describes custom lookup and IP validation. Runtime unit tests use bundled Node v24.19.0. Documentation alone does not prove the deployed connection path.

This is a versioned source snapshot, not an automatically updated policy. Recheck both registries and the chosen Node runtime before controlled transport acceptance, any hosted proposal and activation; add regression cases for changes. Production operation still needs a named policy-maintenance owner/cadence and enforced network controls. Do not silently relax exclusions to make a customer site pass.

## Unit-test evidence

`tests/audit-destination.test.mjs` contains six passing tests covering address exclusions/boundaries, encoded literals, HTTPS URL restrictions, mixed/family-mismatched answer sets, changed resolver-owned data after planning, single-address lookup behavior, Host/SNI settings, certificate-name matching and agent isolation settings. The tests open no sockets. Type checking also passes.

The full local regression command `node --experimental-strip-types --test tests/*.test.mjs` passes **110 tests, zero failures/skips**, including the six new tests and existing disposable-D1 scenarios. Existing databases are not migrated or edited. No dependencies, public contracts or production configuration changed.

`npx tsc --noEmit` and `npm run build` pass; the build emits the existing 19 routes, with Vinext's existing static-classification warning. Documentation validation finds 30 Markdown files and zero broken relative links. No browser verification is claimed because no UI or application route changed.

Certificate-name matching uses synthetic certificate metadata, not a TLS handshake. The changed-answer test establishes that the callback retains its checked snapshot; it does **not** yet demonstrate DNS rebinding resistance over a real connection. Proxy settings and connection-pool settings are asserted as options, not verified against a running proxy or server. No decoded-body, deadline, authentication or service-level claim follows from these unit tests.

## Next local implementation steps and acceptance gates

1. Add an owned, cancellable A/AAAA resolver with bounded results and failure behavior. Every request/redirect must create a fresh validated snapshot; no partial-family fallback after resolver failure.
2. Implement request dispatch with an absolute five-second request cap within the twenty-second scan budget, bounded headers/encoded and decoded bodies, cancellation and unconditional agent/socket cleanup. `https.request` does not enforce these total budgets merely because options exist. Identity encoding is a request preference; reject or safely bound any returned compression.
3. Use disposable local TLS targets/certificates to verify the real lookup → connection → hostname/chain-validation path, changing DNS, ambient proxy variables, failure and cleanup. Test harness routing/trust exceptions must remain outside application/service configuration and must not change system trust.
4. Revalidate each of at most three redirects; fetch only the homepage, final-origin robots file and one eligible sitemap. Prove the 1 MiB/resource and 3 MiB/scan decoded limits and the absence of recursive fetching or script/XML-entity execution.
5. Add deterministic analysis with complete/partial/unavailable outcomes, then a reviewed bounded internal protocol, authentication/deadline coverage, replay protection and aggregate limits. Connect to application persistence only after these checks pass.

All five steps fit the approved local-prototype scope. Provider selection, deployment, service activation, spending, customer scans and production protocol acceptance require separate approval. No new pricing, sales outreach, legal or business commitment was made.
