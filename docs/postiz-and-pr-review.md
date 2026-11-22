# Postiz, social management and PR: website direction

Research and implementation brief — 2026-09-24. Requested by founder, who supplied the upstream `gitroomhq/postiz-app` repository and mentioned earlier work with it. The founder's own fork, deployment and modifications have not been identified. No account signup, source import, connector activation or purchase is part of this review.

Subsequent decision DEC-020: the founder accepted a separate local Postiz-based prototype. The API-adapter-first recommendation below is retained as historical analysis, not the active initial build path. The upstream source is now cloned in sibling `citemotive-postiz/`; this original application is preserved.

## Reference review

These are advertised capabilities from primary sources, not hands-on product certifications. Missing evidence is not a missing feature. This focused update supplements the earlier 14-vendor landscape; it does not claim exhaustive market coverage.

| Reference | What it contributes | Implication for Citemotive |
| --- | --- | --- |
| [Postiz repository](https://github.com/gitroomhq/postiz-app) | Open-source/cloud social management; scheduling, collaboration, analytics and automation | Evaluate reuse of distribution infrastructure rather than recreating all connectors. Do not advertise an installed integration. |
| [Postiz API](https://docs.postiz.com/public-api/introduction), [OAuth](https://docs.postiz.com/public-api/oauth), [integrations](https://docs.postiz.com/public-api/integrations/list) | Third-party app authorization, connected-account listing, post creation/listing and analytics endpoints | Candidate backend provider behind Citemotive's campaign/review workflow. Need live contract, tenancy, revocation and receipt verification. |
| [Buffer](https://buffer.com/pricing) | Content queue/calendar, drafts, AI assistance, community replies, analytics and approvals | Calendar, review and reporting are expected features, not a unique selling point. Availability differs by channel/plan. |
| [Sprout Social](https://sproutsocial.com/features/) | Publishing, engagement, analytics, listening and influencer workflows | Treat inbox, listening and creator collaboration as separate backlog modules; a scheduler does not establish parity. |
| [Muck Rack](https://muckrack.com/) | Media discovery, monitoring, targeted pitching and PR reporting | PR needs contact relevance and relationship workflows, not just another caption template. Its AI visibility offering also undermines a claim that combining PR and AI discovery is unique. |
| [Edelman](https://www.edelman.com/expertise) | Agency expertise in brand communications, media relations, creator marketing, executive positioning and reputation | Distinguish software automation from skilled agency services. Do not imply Citemotive has journalists, talent representation or crisis-response staff. |

## Positioning and differentiation hypothesis

Build a **campaign workspace for small brands and authorized creators**, connecting the story and supporting facts to reviewed content, distribution and evidence. The intended benefit is less coordination across a launch—not a promise that posting produces customers. Social operations, PR preparation and AI discovery belong in the same campaign context, but their current readiness must be shown separately.

This is a hypothesis to validate, not a proven competitor gap. Postiz and Buffer already advertise agent/automation capabilities; “AI agent” alone is not a defensible difference. PR specialists already address monitoring, pitching and measurement. Proposed differentiation: focused launch workflows with a visible record of the source, reviewed revision, application-issued publication receipt and dated outcomes. Buyers must confirm that this improves their work enough to pay.

The previous landscape's managed-service positioning is no longer the primary website pitch. Product-executed workflows are the target under DEC-018. Any eventual managed service must be separately scoped; manual assistant actions are not product execution.

## Postiz reuse decision

**Evaluate an API adapter first; do not fork or replace the application in this website update.** The API documentation explicitly supports third-party applications via OAuth. Citemotive would own campaigns, asset review and evidence mapping; Postiz would supply a connected distribution service if its live behavior meets the acceptance criteria. No “powered by Postiz” or partnership claim is appropriate yet.

The [upstream package](https://raw.githubusercontent.com/gitroomhq/postiz-app/main/package.json) and repository describe a different backend stack from this app: Next.js/NestJS, Prisma/PostgreSQL and Temporal. Self-hosting also requires operating supporting services and social-platform app configuration. [Docker guidance](https://docs.postiz.com/self-host/installation/docker-compose) is deployment guidance, not a validated cost estimate for our workload. CAD 50/month must include the proposed deployment, storage, backups and any model usage; no verified budget fit exists yet.

The [repository licence](https://github.com/gitroomhq/postiz-app/blob/main/LICENSE) is AGPL-3.0. Review the applicable obligations before incorporating or modifying source for a hosted product. This record makes no determination about the legal boundary of a future integration. No Postiz source is copied in this change.

Before activation: identify the founder's prior fork/instance; verify API access and commercial terms; document account grants and encrypted credential storage; test tenant isolation and reconnect; distinguish accepted scheduling from published state; handle uncertain requests without blind retries; retrieve native receipts and available metrics. No credentials in chat or client bundles. LinkedIn remains excluded from the founder's live campaign.

## Website implementation plan

- Keep Citemotive's original ink/orange visual identity; this is not a visual clone of Postiz.
- Replace the audit-led sales hierarchy with social campaign, PR and creator/product launch positioning.
- Homepage: clear audience/value, a labelled workflow illustration, three useful starting briefs, readiness summary and product roadmap. Keep the existing AI-discovery offer separately scoped, not priced as a complete marketing suite.
- Capabilities page: feature families with current states and next requirements; concise source-linked market context and Postiz evaluation notice.
- Wire product, artist and PR entry points to distinct fictional workpad presets. Preserve temporary-state/export and no-publication warnings.
- Keep the external Instagram experiment available as an explicitly manual record, not headline proof of a working product.
- No fabricated customers, testimonials, press logos, live metrics, connected-channel counts or “launch” button that cannot execute.

## Acceptance

Every homepage CTA resolves to an existing route/anchor. Preset links load the promised fictional brief; the PR example produces a PR draft without sending. Unknown presets fall back safely. All planned modules are visibly labelled. No competitor feature is presented as absent solely because this review did not find it. Typecheck/build and focused tests pass; desktop/mobile rendered pages are checked. This delivery updates the website and planning entry points; it does not satisfy connected campaign execution.
