# Agent Shelf: store readiness scan (Phase 1)

Status: implemented for local use and the fictional demo. Not a hosted or public endpoint.

Agent Shelf checks whether AI shopping agents can find, read and compare a store's products, then lists the fixes. It is the first public product in the shared-core plan: readiness first, measured shelf share second (see [launch plan](launch-plan.md)).

## What it checks

| Check | Passes when | Does not establish |
| --- | --- | --- |
| AI search crawlers | robots.txt allows OAI-SearchBot, Claude-SearchBot, PerplexityBot, Googlebot and Google-Extended on a sampled product path, or there is no robots.txt | That a crawler visited, or that a CDN/firewall lets it through |
| Product sitemap | The sitemap (or its product child sitemap) lists product URLs | That every product is listed |
| Product structured data | Every sampled product page has schema.org `Product` / `ProductGroup` JSON-LD in server HTML | Markup accuracy or rich-result eligibility |
| Price consistency | The structured price appears in the page's visible text | Currency or variant correctness |
| Catalog identifiers (Shopify) | Every variant in the public catalog has a barcode | Barcode validity |
| Catalog content (Shopify) | Every catalog product has a 50+ character description and an image | Description quality |

Per product it checks 7 required attributes (name, description, image, brand, price with currency, stock status, GTIN or MPN) and 4 recommended ones (SKU, ratings, shipping, returns). Required means agent shopping surfaces and merchant feeds commonly need it; this is an editorial checklist, not a ranking formula.

Google-Extended counts as a search crawler because Google documents that Gemini's Google Search grounding does not use pages that disallow it. Training crawlers (GPTBot, ClaudeBot) and on-request fetchers (ChatGPT-User, Claude-User, Perplexity-User) are reported for information only. Blocking training is the store's choice and never counts against it. Crawler names were reviewed on 2026-12-06 against the operators' documentation.

## How a scan runs

1. `services/audit-executor/collect-store.mjs` fetches at most **8 resources** from the store's own origin using the bounded transport's fixed `store` profile (6 MiB total, 1 MiB per resource, 5 s per request, 40 s per scan; public addresses only, DNS pinned per hop, 3 redirects max): homepage, robots.txt, sitemap, one child product sitemap, the public Shopify catalog (`/products.json`, Shopify stores only) and 3 product pages.
2. All parsing runs in the existing terminable analysis worker (48 MB heap, 2 s per job) and its output is schema-checked (`analysis-contract.mjs`).
3. `lib/agent-shelf/readiness.ts` composes findings, the per-product table and a prioritised fix queue. Missing evidence stays `unknown`.

The website discovery audit keeps its original `website` profile (3 resources, 3 MiB, 20 s); profiles are fixed names, so callers cannot supply their own limits.

## Running it

```sh
# Fictional before/after demo in the browser
node --experimental-strip-types scripts/run-demo-preview.mjs   # then open /demo/shelf

# One real public store, from your own machine
node --experimental-strip-types scripts/scan-store.mjs https://store-domain.com
node --experimental-strip-types scripts/scan-store.mjs https://store-domain.com --json

# Tests
node --experimental-strip-types --test tests/agent-shelf.test.mjs
```

Use the CLI for occasional, founder-run scans of public storefronts (for example, the 20-store outreach sample). It is not a crawler: one scan is eight requests. Nothing is stored. A hosted, customer-facing scan remains gated on the launch plan.

## Limits

- Static HTML only; JavaScript-rendered product data is reported as missing, which is also what many crawlers see.
- Three product pages and the first 250 catalog products are a sample, not the whole store.
- Readiness is not shelf share: this scan does not measure how often assistants recommend the store. That is the measurement core's job.
