# Expanded campaign website and workpad

Date: 2026-09-24. Authority: DEC-015. Plans: [campaign expansion](../campaign-expansion-plan.md), [competitive landscape](../competitive-landscape.md).

## Delivered locally

- Repositioned homepage for product/company and authorized personal-brand campaigns; Toronto location, concrete workflow, example use cases, capability boundaries and paid-value explanation.
- `/campaigns`: working temporary brief-to-draft workpad with distinct fictional product and Toronto artist examples. Validated facts/source notes, audience, tone, goal, destination, dates and channels. Ten drafts for the four-channel product example; seven for the three-channel artist example.
- Editable channel copy and dates; revision-sensitive self-review; cancellation/replacement confirmation; editorial agenda; goal-specific measurement guidance; HTTPS UTM links; Markdown and JSON downloads.
- `/capabilities`: explicit separation of usable planning, fictional audit/report demonstrations and future connected services.
- Updated navigation, page metadata and preview privacy notice. Preserved original AI-discovery routes and the US$1,500 six-week pilot scope; did not apply that price to broader PR/social delivery.
- Updated business/PRD scope and decision records under `docs/`. No new database schema or API required for this temporary planning slice.

## Verification

- `npx tsc --noEmit`: passed.
- `npm run build`: passed, including new campaign and capabilities routes (26 routes listed). No lint run.
- Full Node test suite: **203 passed, zero failed**, with the local-runtime permissions required by disposable Miniflare/HTTP/TLS fixtures. The first sandboxed attempt failed on prohibited local listeners/runtime initialization; the successful rerun did not change the tests to hide those failures.
- Five new focused campaign tests cover both examples, invalid inputs, UTM behavior, review/revision resets and export content. These also passed independently after the date-boundary refinement.
- Browser: actual Build action produced 10 drafts; three review checks enabled self-review; editing reset all checks and disabled the reviewed action. Cancelling replacement preserved edited copy. Confirming replacement produced the seven-draft artist pack.
- Actual browser downloads of both JSON and Markdown were read and checked for the artist name, seven assets, source notes and the explicit non-publication disclosure.
- Fresh navigation cleared the campaign as disclosed. A non-HTTPS destination produced the field-specific error and no draft output; the workpad also had no horizontal overflow at 320px.
- Desktop homepage visually inspected at 1440×1000. Workpad/mobile homepage visually inspected at 390×844 without horizontal overflow or framework overlays. Capabilities checked at 320px without horizontal overflow. Browser error command reported no page errors in sampled flows.
- Transient snapshots immediately after dialog animation sometimes still showed its closing overlay; settled snapshots confirmed the intended state. Global heading styles were corrected for dialog titles.

## Boundaries and next implementation

This is a working local website and planning tool, **not completion of the full marketing/PR platform or competitive parity**. Templates are not a model agent. The workpad makes no network/model calls for drafts, stores no campaign in a customer account and uses no localStorage. Export before leaving; drafts clear on reload. Self-review is not authenticated customer approval. Tagged links are not measured clicks.

No live posts, email/pitches, ads, payments or real customer outcomes were generated. Official publishing integrations, model access, licensed media/listening data, saved multi-tenant workspaces, client approvals and analytics remain in the staged backlog. Customer/account access and commercial operating details must be established before activation.

Read-only Sites check on this date: project `appgprj_6ab3b14391448191a8c50ee32c367bfe`, active, owner role, custom policy with only the owner allowed, no groups/editors/external visitors, version 0, no live URL. No deployment or paid resource was created. Billing entitlement and a complete provider bill within CAD 50/month remain unverified. The catalogued Sites skill/script installation was unavailable on a later read; existing local source was preserved and normal local framework/browser tools were used. Do not report this preview as hosted production.
