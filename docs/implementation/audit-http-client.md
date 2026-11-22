# Local HTTP execution adapter and portable client

2026-09-23. Local-only work under DEC-013 / [AMEND-002](../architecture/audit-transport-proposal.md), extending the [execution protocol](../architecture/audit-execution-protocol.md). No deployment, provider activation, customer scan or application database migration.

## Implemented boundary

`services/audit-executor/local-http-server.mjs` exposes the existing signed execution handler on **127.0.0.1 only**, using an ephemeral port by default. It is a test/prototype API, not a production launch command. It checks the exact authority/path/method, rejects duplicate headers, caps headers at 8 KiB and 32 fields, permits at most eight connections, closes after one request, bounds incomplete headers to two seconds and request receipt to three seconds, and applies a 25-second absolute socket lifetime. The handler retains its separate one-second/4-KiB body limit. Disconnects abort execution; closing the adapter closes sockets, signals cancellation and waits for handler jobs.

`lib/server/audit-execution-client.ts` uses Web Crypto, fetch and the shared strict schemas in `lib/audit-execution-contract.ts`, without Node imports. Trusted configuration fixes the endpoint and signing key. Only `isolated-local` is accepted. HTTPS is supported in configuration; HTTP is permitted only for an explicit `127.0.0.1` port. This exception is for disposable local tests and is not an approved hosted transport.

The client prepares one immutable request identity, signs the exact body and makes one request with redirects disabled. It never automatically retries or generates replacement identities. It bounds responses to 64 KiB, validates UTF-8/JSON, known fields, source provenance, timestamps, request identity and website correlation. Its deadline includes at most one additional second for receiving the result and cleanup; this does not extend the service's maximum 20-second execution window. Raw transport errors are not exposed.

| Outcome | Meaning and caller obligation |
| --- | --- |
| `not_dispatched` | Validation, signing or pre-dispatch cancellation failed; no request was sent by this call |
| `not_started` | A validated service error/status pair confirms rejection before admission; public quotas and retry rules still apply |
| `uncertain` | Work may have been admitted, including replay refusal, disconnect, timeout or invalid response; do not silently create a fresh scan identity |

The app must durably persist the prepared attempt **before dispatch**. Neither this client nor the admission store caches results or implements application reconciliation. The synthetic audit-creation handler must not be connected unchanged: its fixture retry behavior does not resolve a lost service response. No active application route imports the new client; public audit POST remains HTTP 503.

## Verification

- Real localhost HTTP tests cover Web Crypto/Node signature interoperability, replay refusal without rescanning, invalid configuration/input, unauthorized responses, caller cancellation, deadlines, authority/header limits and incomplete headers.
- A separate response server exercises redirects (a redirect trap receives zero requests), oversized/truncated bodies, wrong content type, mismatched identity, private source URLs, unexpected fields, service failure and hanging replies. Each execution sends only one request.
- An in-memory browser-targeted bundle runs inside disposable Miniflare, **without `nodejs_compat`**, and signs, sends, validates and attempts a replay against the Node HTTP adapter. One execution is admitted. This proves local runtime compatibility, not hosted connectivity or secret provisioning.
- A separate integrated case crosses the real HTTP adapter into the actual collector, controlled DNS/TLS transport and analysis workers. It returns eleven passing checks and exactly the homepage, robots and sitemap target requests; replay creates no additional fetch. The controlled outbound harness's localhost mapping/test CA remain test-only.
- The full suite passes **167 tests, zero failures/skips** on bundled Node v24.19.0. Type checking and production build pass. New service `.mjs` files are runtime-tested, not covered by the TypeScript project pattern. No UI changes or new browser-journey verification are claimed.

Tests use temporary databases, synthetic keys and fixture results/sites. Servers, Worker runtimes and test-owned directories are cleaned up. No new long-running service is left active.

## Remaining work and gates

The subsequent [execution-recovery coordinator](../architecture/audit-execution-recovery.md) implements local durable checkpoints and uncertain-result handling in the existing reservation model. Final creation/report integration, real provenance storage, and the creation → saved audit → inquiry browser journey remain incomplete. Any material API/database design changes need their own recorded review. Hosted TLS, caller/service isolation, ingress abuse protection, process-level resource controls, shared admission durability/recovery, key management, provider/cost decisions and service activation remain separately gated. There is no claim of production safety certification, customer reach improvement or a completed business.
