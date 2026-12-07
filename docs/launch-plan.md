# Launch plan: shared core, Agent Shelf first

Version: 0.1. Prepared 2026-12-06 under [DEC-021](decision-log.md). Prices checked 2026-12-06; recheck before any spend.

Status: **plan, not deployment or spending approval.** Each gate below needs a founder go-ahead. Nothing here has been provisioned.

## Where things stand

| Piece | State |
| --- | --- |
| Agent Shelf readiness scan | Built ([docs](agent-shelf.md)): analyzer, bounded collector, demo at `/demo/shelf`, local CLI. Not hosted. |
| AI-answer measurement core | Built ([docs](measurement.md)): OpenAI, Perplexity and Gemini adapters, repeated sampling, 95% ranges, hard budget cap, local CLI. Needs API keys; never run against live APIs yet. |
| Website discovery audit and B2B pilot workflow | Built earlier; local synthetic data only (see [launch readiness](launch-readiness.md)). |
| Hosting, public sign-in, payments, privacy/terms, sender email | Not started. Gated below. |
| Customers | None. |

## Order of work

### Phase A: prove demand locally (US$0 to ~US$15, no hosting)

1. Pick one vertical (for example home-office or consumer-electronics accessories on Shopify).
2. Run `scripts/scan-store.mjs` on 20 public stores from your own machine. Keep the JSON outputs as outreach material.
3. Run one small measurement panel for 2–3 of those stores (see budget below) to show what shelf share looks like with ranges.
4. Book 10 calls with e-commerce marketing leads. Test whether "agents can't read your products" lands harder than "you're invisible in ChatGPT".

**Gate A → B:** at least 3 of 10 calls ask for the scan on their own store or for a price. Otherwise revisit the wedge before spending on hosting.

### Phase B: hosted free readiness scan

The free scan is the lead magnet: a visitor enters a store URL and gets the readiness report. No account needed; an email address only if they want the report kept.

Build work (code, no spend until deploy):

- Hosted adapter for the audit executor, per the existing [approval packet](launch-readiness.md#approval-packet-required-before-provisioning): authenticated ingress from the web app, per-IP and global scan quotas, redacted logs, health checks, shutdown switch.
- `POST /api/shelf-scans` and a report page reusing `ShelfDemo`'s components, using the same signed request and durable admission pattern as the website audit.
- Rate limits sized so the worst case fits the budget: for example 30 scans per hour globally and 3 per IP per day.

Hosting (recommended, cheapest that meets the controls):

| Item | Choice | Cost (USD/month) |
| --- | --- | --- |
| Web app and D1 database | Existing Sites/Cloudflare direction | Confirm entitlement; assume ~0 at pilot scale |
| Audit executor | Render Starter web service (512 MB) + 1 GB disk | 7.25 |
| Domain | Any registrar | ~1–2 |

Render listed no Canadian region when checked in September 2026 (recheck); choose Ohio or Virginia for proximity unless a customer requires data residency.

**Gate B:** founder approves the exact provider, account owner, region, monthly ceiling and the acceptance tests in the approval packet. Then deploy, run the controlled acceptance tests, and only then open the public form.

### Phase C: paid tiers

- **Agent Shelf monitor** (self-serve, pricing hypothesis US$299–999/month by SKU count and prompt volume): needs account sign-in, a stored panel per customer, a monthly measurement job, Stripe Checkout with signed webhooks, and entitlement checks on the server.
- **Managed fix-it tier** (near the existing US$1,500 pilot): the current operator workflow plus the readiness and measurement reports.

Sign-in: customers need real accounts only in Phase C. The current app has a local mock sign-in for development and relies on the hosting platform's identity in production, which still needs verifying. Choose then between the platform identity and a dedicated provider; the free scan in Phase B needs neither.

**Gate C:** contracting identity (sole proprietor or corporation), privacy policy and terms reviewed for Canada (PIPEDA, plus CASL for any marketing email), sender address, payment and tax setup (GST/HST registration once revenue passes CAD 30,000 in four consecutive quarters).

## Budget within CAD 50/month (~US$36)

Measurement is the variable cost. Prices as listed by each provider on 2026-12-06:

- OpenAI web search: US$10 per 1,000 tool calls plus search content tokens at the model's input rate. One answer can trigger several searches.
- Gemini grounding with Google Search: the first 5,000 grounded prompts per month are free (shared across Gemini 3 models), then US$14 per 1,000 search queries, plus tokens.
- Perplexity Sonar: US$5–12 per 1,000 requests depending on search context size, plus US$1 per million tokens.

| Panel per month | Calls | Rough cost (USD) |
| --- | --- | --- |
| 3 engines × 200 prompts × 10 runs (the earlier plan) | 6,000 | ~45–90 (over the ceiling) |
| 3 engines × 50 prompts × 10 runs | 1,500 | ~10–25 |
| 3 engines × 20 prompts × 5 runs (Phase A demo per store) | 300 | ~2–6 |

Phase B fixed costs (~US$8–10) plus a 1,500-call panel fit under the ceiling. Real per-call costs depend on model choice and how many searches each answer triggers: run a 30-call panel first, read the provider dashboards, then set `usdPerCall` in the panel config from actual numbers. The CLI refuses any panel whose estimate exceeds its budget.

## What you need to do

| When | Action |
| --- | --- |
| Now | Review and merge PRs #1–#3. Run `scripts/scan-store.mjs` on a few real stores and tell me if any result looks wrong. |
| Phase A | Create API keys for the engines you want (OpenAI, Perplexity, Gemini) on your own accounts, set a monthly spend limit in each dashboard, and keep the keys in your shell environment only. Choose real model names for the panel config. |
| Gate B | Approve a Render account (or alternative), region, domain and monthly ceiling. |
| Gate C | Decide business structure; provide the sender email; set up Stripe; review privacy policy and terms. |

## Risks

- Platforms can ship their own brand dashboards or change crawler rules; owning the fix workflow and commerce integrations matters more than the measurement alone.
- API answers can differ from the consumer apps; every sample is labelled `api` and reports must say so.
- Query costs grow with prompts × runs × engines; the runner's hard cap and the panel sizes above keep this bounded.
