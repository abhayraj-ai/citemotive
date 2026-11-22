# Local audit-execution protocol and admission evidence

Version 0.1, 2026-09-23 (America/Toronto). Local prototype work authorized by DEC-013 / [AMEND-002](audit-transport-proposal.md). **Not a hosted protocol acceptance, provider/storage choice, deployment or activation approval.** The application public API, D1 schema and live-scan readiness remain unchanged.

## Boundary and implementation

`services/audit-executor/execution-service.mjs` implements an internal Web `Request` → `Response` handler for `POST /internal/v1/audits`. It invokes the [bounded collector](../implementation/collected-audit-demo.md) only after authentication, input validation and durable admission. It receives no app database credentials, contacts, report capabilities or customer pilot data.

The original handler milestone did not include a listening HTTP server. The subsequent [local HTTP adapter and portable client](../implementation/audit-http-client.md) now exercise this boundary over disposable localhost sockets, including a Worker-runtime caller. No remote resource, hosted TLS ingress, routing registration or active application adapter was created. A context other than `isolated-local` is refused. The collector dependency can be replaced only by trusted local test code, not by a request field.

## Request contract

The exact UTF-8 JSON body (maximum 4 KiB) has only:

```json
{
  "version": "audit-execution-v1",
  "requestId": "<32 lowercase hexadecimal characters>",
  "websiteUrl": "https://normalized-public-origin.example.com/",
  "expiresAt": 1790000000000
}
```

The example timestamp is structural, not a usable authorization. `websiteUrl` must already be canonical HTTPS origin syntax with no credentials, custom port, path or query. Destination policy is repeated during actual collection.

Required headers: `Content-Type: application/json`, `X-Citemotive-Key-Id`, `X-Citemotive-Issued-At` (13-digit epoch milliseconds), `X-Citemotive-Nonce` (32 lowercase hexadecimal characters) and `X-Citemotive-Signature` (64 lowercase hexadecimal characters). No content encoding is accepted. Streamed body bytes are counted, with a one-second read deadline and cancellation. The future network adapter must independently bound headers, sockets and slow uploads; a Web handler alone does not provide network ingress protection.

The signature is hexadecimal HMAC-SHA256 over these newline-separated values, with no trailing newline:

```text
audit-execution-v1
POST
/internal/v1/audits
<key ID>
<issued-at header>
<nonce>
<SHA-256 hex digest of exact body bytes>
```

Keys must be at least 32 bytes, generated securely and scoped to one service/environment. IDs are versioned non-secret labels. Known-key signatures are compared using constant-time byte comparison. Unknown keys and invalid signatures receive the same generic unauthorized code. The active key is checked again after reading the body, so revocation during a slow body read is respected. Already admitted executions are not automatically cancelled by key-ring removal; they remain deadline-bounded. Hosted secret distribution, rotation, revocation and caller isolation remain operational acceptance work.

Expiry must be after issue time, at most 20 seconds later, and still in the future when admitted. Issue time may be at most five seconds ahead of service time. Collection receives only the remaining time, capped at 20 seconds; original per-request and parser limits still apply. Local admission rejects clock rollback relative to its last admitted timestamp.

## Minimal local admission database

`local-admission-store.mjs` uses Node's SQLite module in a dedicated local-prototype file. This is separate from D1 and does not alter any existing application migration. Initialization refuses unrelated databases. WAL mode, full synchronous durability, a short lock timeout and `BEGIN IMMEDIATE` protect admission transactions. No remote database/provider choice follows from this implementation.

| Table | Stored data and purpose |
| --- | --- |
| `audit_execution_meta` | Version, fixed daily/concurrency ceilings, last admitted time; reopening with changed ceilings is refused |
| `audit_execution_attempts` | SHA-256 of nonce and request ID, admission/retention times, active/finished state; unique constraints block reuse across key IDs |
| `audit_execution_days` | UTC-day admitted-work count shared by all handles using this file |

Default ceilings are two active executions and 100 admissions per UTC day; local initialization may lower, not raise, them. Every admitted execution consumes quota even if collection fails. Replays and refusals do not create another execution. A single transaction performs replay checks, workload checks, insertion and counter update. Finishing releases the active slot but retains replay metadata for 24 hours. Only finished expired entries are cleaned up during later successful admission; active entries are never silently expired.

An abandoned active slot survives restart and continues consuming capacity. This deliberately fails closed: there is no assumption that a deadline proves a possibly stuck process has stopped. A separately verified reconciliation procedure is required before production. There is no administrative reset endpoint in this prototype.

Stored admission data contains no website URL, source body, signing key, original nonce, original request ID, result or contact information. Two independent database handles are tested against the same local file, including restart. This does **not** prove multi-host/distributed coordination; any hosted topology/storage selection needs its own concurrency, durability, clock and recovery verification.

## Response contract and failure behavior

Success is HTTP 200 with `{ "version": "audit-execution-v1", "requestId": "…", "data": <collector result> }`, at most 64 KiB. `execution-contract.mjs` strictly validates known fields, all eleven unique checks, source roles, complete/partial consistency, meaningful evidence, public URLs, successful redirect chains, original/final homepage correlation, final-origin robots/sitemap selection and observation timestamps. Known checks require fetched, eligible HTTP evidence. Unknown fields, arbitrary raw-source fields, stale/contradictory evidence and oversized output are refused rather than forwarded.

All responses are JSON and `no-store`. Error text is generic and never contains raw DNS/socket/SQLite errors, source text or a key. Core status mapping:

| Status | Meaning |
| --- | --- |
| 400 | Invalid, oversized, encoded, malformed or incomplete input |
| 401 | Unknown key, invalid signature or expired/inconsistent authorization window |
| 404 / 405 | Wrong path/query or method |
| 409 | Previously consumed nonce/request ID, or explicit cancellation |
| 422 | A destination fails the actual collection safety policy |
| 429 | Shared concurrency or daily-work limit; bounded Retry-After is supplied |
| 503 / 504 | Unavailable/invalid output or storage; collection timeout |

Admission is durably finished before success is returned. A finish acknowledgement failure produces unavailable, not an unverified success. Failed collector output still consumes its execution and releases the slot when storage is working.

### Once-only is not response caching

The service intentionally does not store customer reports. Reusing either nonce or request ID returns replay refusal, including after a lost response or service failure. It does not re-run collection or retrieve a cached result. A caller must not create new execution IDs automatically to disguise a retry or bypass scan allowances.

The application integration must persist an execution-attempt identity before dispatch, distinguish an unavailable result from a known-not-started request, honor public idempotency/quota rules and make any permitted new scan attempt explicit and separately budgeted. The existing application atomic save/retry receipt protects database writes; it does not by itself resolve a lost service response. This remains an integration requirement, not a claim of end-to-end exactly-once delivery.

## Verification evidence

The dedicated protocol suite uses synthetic signing keys/results and disposable SQLite files. It covers valid/correlated execution; tampered body/header/path/method/signature; unknown keys and expiry; bounded bodies and unsafe inputs; reuse across request IDs/nonces/key versions; shared-handle concurrency; daily allowance after failures; close/reopen persistence; redacted stored data; clock rollback and immutable limits; unavailable storage/uncertain completion; retained abandoned slots; finished metadata retention; refusal of unrelated databases; contradictory/secret-bearing/oversized output; slow body cancellation and key revocation during reads.

The existing controlled DNS/TLS suite additionally sends a signed request through the **real collector and analysis workers**, verifies all eleven after-fixture checks and three resource statuses, then replays the request and verifies no additional HTTP target fetch occurs. The service handler is called in-process; outbound DNS/TLS uses the previously disclosed localhost harness. This is not an ingress/TLS deployment test.

The final full regression command `node --experimental-strip-types --test tests/*.test.mjs` passes **148 tests, zero failures/skips**, on bundled Node v24.19.0. The dedicated protocol file contributes 14 tests including its parent, plus one additional signed-collector integration case in the DNS/TLS suite. Type checking and production build pass with the existing 19 routes and Vinext static-classification warning. New `.mjs` modules are runtime-tested rather than included in the TS project's type-check pattern. [The implementation register](../implementation/baseline.md) tracks overall readiness. No UI/browser verification is claimed for this service-only work. No customer data, external website scan, migration of an existing database, deployment, spend or outreach occurred.

Node's [SQLite documentation](https://nodejs.org/api/sqlite.html) and [cryptography documentation](https://nodejs.org/api/crypto.html) informed the implementation. Bundled Node v24.19.0 is the exercised runtime; Node SQLite's availability/stability and host behavior must be checked for the eventual approved deployment runtime.

## Remaining gates

Local HTTP/client, network-limit and cancellation evidence is now recorded in the [follow-up milestone](../implementation/audit-http-client.md); the 148-test result above is historical. Execution-attempt persistence/reconciliation and the creation → saved report → inquiry browser journey remain incomplete. The final protocol review must include these results. Hosted ingress TLS, exclusive service keys, verified hosted client destination restrictions, unauthorized-traffic limits, process/container resource controls, cross-instance storage/recovery, provider/region/cost, logging/retention and launch remain separately gated. This prototype does not authorize production traffic.
