# Bounded audit transport and controlled DNS/TLS evidence

Updated 2026-09-23 (America/Toronto). Local-only work under DEC-013 / [AMEND-002](../architecture/audit-transport-proposal.md). This advances the [options-only foundation](audit-transport-foundation.md); it is not a deployed audit service or permission to scan customers.

Follow-up: the [collected audit demonstration](collected-audit-demo.md) adds role selection, successful redirect provenance, isolated analysis and a computed before/after fixture run. Its 133-test result supersedes this transport-only 120-test snapshot; hosted service acceptance is still incomplete.

## Implemented internal contract

`services/audit-executor/bounded-transport.mjs` exports `createScanTransport({ signal?, scanMs?, requestMs? })`. Only these configuration keys are accepted. Unknown overrides—including private-address exceptions, ports, CA certificates, lookup functions and proxies—are rejected. Defaults are 20,000 ms per scan and 5,000 ms per request; trusted local code may shorten but never increase them.

The returned handle provides:

- `fetch(httpsUrl)`: one sequential logical resource, with no automatic retries and no more than three manual redirects. Returns status, final URL, decoded text/byte count and only the content-type and X-Robots-Tag headers. It never returns cookies, authentication challenges or arbitrary response headers.
- `usage`: an immutable snapshot of logical resources, dispatched requests and consumed decoded bytes, including bytes consumed before a failure.
- `dispose()`: cancels outstanding work and releases the scan timer/caller-abort listener. The owning scan must call this in `finally`.

At most three logical resources can be attempted; concurrent fetches on a handle and fetches after disposal are refused. Resource roles (homepage, robots and sitemap) are **not yet selected/enforced by this transport layer**; that is the next collector's responsibility. The module is internal, has no public HTTP endpoint and is not imported by application routes.

## Enforced collection lifecycle

1. Validate HTTPS/domain-only destination syntax. For every hop, create an owned Node resolver and query both A and AAAA. `ENODATA` alone represents an absent family; resolver failures or NXDOMAIN do not silently fall back to the other family. Bound results and validate every address before creating request options.
2. Connect through the existing single-address lookup closure, with original Host/SNI and normal certificate validation. Use a new agent for every hop, with no keepalive/session pooling or ambient proxy configuration. No service authentication or cookies are included.
3. Bound DNS, connection, TLS, headers and body within the same absolute request deadline and overall scan deadline. Monotonic checks supplement cancellation timers. Cancelling the scan cancels its resolver and destroys active request/response/decompression streams.
4. Cap headers at 16 KiB and encoded content at 1 MiB/resource. Request identity encoding, but support bounded streaming gzip, deflate and Brotli when returned. Reject unsupported/stacked encodings, malformed compression, truncated HTTP bodies and oversized content. Decompressor chunks are 16 KiB; accepted decoded content is at most 1 MiB/resource and 3 MiB/scan. A rejected crossing chunk can make diagnostic consumed-byte counters exceed the cap; it is not retained in the returned body.
5. Handle redirects manually, discard their bodies and revalidate/re-resolve their destinations. Refuse credentials, HTTP downgrades, literal/private/mixed addresses and a fourth redirect. Build every hop's headers afresh.
6. Destroy the per-hop agent on every exit. Errors exposed by this layer have fixed messages/codes, not raw DNS, socket, URL or certificate diagnostics. Non-2xx final responses are returned with their real status for the future collector to interpret; they are not automatically converted into passes.

No resolver, TLS or safety overrides were added to application configuration. No schema, migration, package dependency, public API contract, readiness flag or hosting configuration changed. The earlier exploratory `lib/safe-fetch.ts` remains unused by live-audit routes; this implementation is not silently wired in as its replacement.

## Controlled test arrangement and limitations

`tests/audit-transport.test.mjs` creates a disposable self-signed certificate/key, a localhost HTTPS server, a localhost UDP DNS server and a localhost proxy trap. Node's actual resolver exchanges A/AAAA packets with the UDP fixture. Other failure scenarios use deterministic resolver method stubs.

The HTTPS harness preserves the production agent, original pinning callback, hostname validation, Host/SNI, body processing and cleanup. After asserting that the original lookup returned the checked public fixture address, it maps that address to the local HTTPS listener and supplies its random port and per-request test CA. These three substitutions live only in the test file. They never alter the production address policy or the OS trust store. No public IP or external DNS service is contacted.

This exercises real local DNS packets, TCP/TLS and HTTP streams, but **does not certify a hosted provider's routing, egress firewall, resolver, proxy environment or direct connection to a real public address**. The changed-answer case establishes that the checked snapshot is used once despite subsequent resolver changes, through the disclosed local routing harness. IPv6 address policy is unit-tested; an actual IPv6 socket/TLS path remains unverified. DNS TCP fallback and deployed runtime behavior also remain acceptance work.

Timers cannot preempt a synchronous event-loop stall. Monotonic checks refuse results after deadlines, but future HTML/robots/XML analysis needs a bounded execution/termination design; these transport tests are not parser isolation proof. No complete/partial technical audit or customer-reach result is claimed by this transport-only slice.

## Verified scenarios

Nine subtests plus the parent test (ten total) cover:

- A single pinned lookup, unchanged Host/SNI and zero contacts to the ambient proxy trap.
- Untrusted certificates and incorrect certificate names failing before HTTP delivery.
- Three accepted redirects, fourth-hop refusal, fresh resolution, unsafe redirect destinations and no forwarded cookies/credentials.
- Whole-hop failure on an unavailable DNS family; resolver cancellation, real A/AAAA packets, mixed public/private refusal and unanswered DNS timeout.
- gzip/deflate/Brotli decoding, exact byte counts, large encoded/decoded bodies, malformed compression, truncation and oversized headers.
- Absolute timeout of silent and continuously streaming peers; overall scan timeout and caller cancellation.
- Three exact 1 MiB resources, refusal of a fourth resource, aggregate decoded overflow and no pooled agents.
- Busy/disposed handle refusal and rejection of configuration that expands time limits or introduces test-only overrides.
- Closed client sockets after successes, failures and cancellations; disposable test certificate/server cleanup.

The tests initially found ambiguous timeout classification when the overall scan deadline preceded the request deadline. The timer now reports the limiting deadline consistently. The local DNS harness also needed one-time per-resolver setup before concurrent queries; that harness issue was corrected without changing production DNS settings.

Verification on bundled Node v24.19.0:

- `node --experimental-strip-types --test tests/*.test.mjs`: **120 passed, zero failed/skipped**.
- `npx tsc --noEmit`: passed. The new `.mjs` modules are exercised by runtime tests; the repository's TS include pattern does not type-check them.
- `npm run build`: passed, existing 19 routes; existing Vinext static route-classification warning only.
- No UI changes, dev-server startup or new browser-verification claim.

Node's [DNS documentation](https://nodejs.org/api/dns.html), [HTTPS documentation](https://nodejs.org/api/https.html), [HTTP documentation](https://nodejs.org/api/http.html) and [compression documentation](https://nodejs.org/api/zlib.html) informed the implementation; the local runtime tests provide the evidence above, not those references alone.

## Next work and unchanged gates

Implement the three-role collector and bounded deterministic analysis, retaining provenance and unknown/unavailable states. Exercise a full controlled before/after example through that collector, then design/test the authenticated bounded service protocol, replay/concurrency control and application persistence adapter. Hosted protocol acceptance, provider/cost/region selection, deployment, live scans and launch remain separately gated. The website's existing fictional demos remain available; this work does not prove improved customer reach or complete the company goal.
