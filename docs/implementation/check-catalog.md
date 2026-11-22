# Technical demo check catalog

Version: fixture analyzer v1. Status: implemented for synthetic examples only. Live collection is disabled. Source of truth: `lib/audit-core.ts`; fixtures: `lib/demo-fixtures.ts`.

| Check | Passing condition in the current implementation | What it does not establish |
| --- | --- | --- |
| OAI-SearchBot rules | Interpretable supplied robots rules permit homepage path, or robots response is 404 | Actual crawler/CDN access or a visit |
| Googlebot rules | Same rule evaluation for Googlebot | Google indexing |
| Indexing directives | No `noindex`/`none` in selected meta/header text | Index status; directives are currently combined, not fully agent-specific |
| Title | Stripped title has 10–120 characters | Semantic quality or a ranking rule |
| Description | Trimmed description has at least 40 characters | Accuracy or ranking impact |
| Primary heading | Exactly one nonempty H1 | Whether the wording describes the product well |
| Readable text | At least 150 approximate words after removing script/style/noscript | Rendered visibility, quality, or completeness; navigation counts too |
| Buyer links | A supplied href includes pricing/features/integrations/use-cases/solutions/compare terms | Destination existence, same-origin status, or useful page content |
| JSON-LD | At least one block; all detected blocks parse as objects/arrays | Schema validity, completeness, truthfulness, or rich-result eligibility |
| Canonical | Supplied canonical resolves to an HTTPS URL | Correctness, same-site relationship, fetchability, or indexability |
| Sitemap | Supplied 2xx response contains a urlset/sitemapindex root pattern | Well-formed XML or every referenced page being valid |

Crawler checks are unknown for unavailable/non-success responses other than 404, or detected HTML masquerading as robots. Sitemap is unknown when the supplied response status is unavailable. Review is a heuristic action signal, not a finding of lost customers or a mandatory fix.

The direct fixture parser uses bounded strings and regular-expression extraction; it is not a standards-complete HTML, robots, XML, or structured-data validator. The subsequent [bounded collector](collected-audit-demo.md) runs extraction in terminable workers, limits JSON-LD nesting and preserves unknown states for JavaScript-only/uninterpretable resources. Its sitemap root/closing-tag check rejects entity declarations but still does not validate full XML. Review malformed/ambiguous content, directive scoping, encoding and URL matching before live scans. The old permissive URL normalizer and DNS-preflight fetcher are not reachable from current audit endpoints. The inquiry URL validator is syntax-only and performs no network request.

The controlled fixture moves 10 checks from review to pass. Its one existing H1 already passes before improvement—an example of why a passing heuristic must not be sold as product understanding or visibility. Counts have no weighting, percentile, visibility label, or causal/business interpretation.
