# Campaign expansion: implementation plan

2026-09-24. Active under DEC-015; replaces the proposal-only direction, not the original pilot's commercial terms. Toronto, Ontario; infrastructure planning ceiling CAD 50/month. No corporation or customer-account authority is inferred.

## Full target

A marketing/PR product for company and authorized personal-brand campaigns: brief, factual source material, campaign assets, reviewed revisions, authorized distribution, attributable outcomes and reports. Preserve AI visibility as a module. The [competitive backlog](competitive-landscape.md) tracks additional feature families; none are discarded merely because the first implementation is smaller.

## Delivery sequence

1. Update the website's positioning and navigation; explain current capabilities and differences between planning, publishing and measured outcomes. Preserve existing audit/pilot demos and price boundaries.
2. Implement a usable campaign workpad: product/person brief, editable channel templates, dated editorial agenda, source/rights review checklist, revision-sensitive draft review, HTTPS UTM links and Markdown/JSON exports. This is an explicitly temporary planning tool, not a durable customer workspace, autonomous AI agent or publication queue. No model, social API or customer database call is made. Export before leaving; no browser storage masquerading as a saved account.
3. Add durable campaign/asset storage behind authenticated organization membership, then extend exact-revision customer approvals and audit history. Design and migrate D1 schema before claiming saved campaigns. Do not mix anonymous workpad inputs with the existing fictional operator database.
4. Add one official distribution connector and bounded model generation only after verifying account permission, cost, platform constraints, review, duplicate prevention and shutdown controls. Broaden channels based on verified acceptance, not advertising copy.
5. Connect authorized analytics/CRM and PR/listening providers; complete hosting, identity, recovery, retention and privacy checks. Validate paid delivery with real customers; no fake traction.

## First slice technical design

- HLD: existing server-rendered site plus client-only transient planning workpad. Existing server/D1 pilot system remains separate and unchanged.
- API/DB: no new API or database entities for the temporary tool. Durable campaign APIs and tenant model remain required in step 3; no persistence claim until implemented and tested.
- LLD: pure typed brief validation/template/export functions; React form and asset editor; no arbitrary HTML, remote fetches, hidden model calls or image uploads. HTTPS destinations only, no credentials, strip fragments when creating public UTM links.
- UX: first viewport offers example briefs and editable fields, followed by an asset list/editor, planned agenda and export. Show template origin and non-publication status prominently. Editing content invalidates its draft review; regeneration requires confirmation when it would replace edits. Existing generated plan must remain tied to the brief used to create it.
- Privacy: inputs stay in the open browser page and user-triggered downloaded files; reload clears the draft. No localStorage or tracking pixel. Do not solicit secrets or confidential records. Exports may contain the entered text; warn users to review before sharing.
- Acceptance: product and personal-brand examples differ; malformed URLs/dates and empty required fields rejected; output changes with brief; review resets after edit; UTM parameters parse; all exports reflect current revisions; reset/regeneration confirmed; mobile and keyboard controls usable; no publishing/AI/query claims.

The initial slice is genuine usable planning functionality, not proof that the full target or competitive parity is done. Full completion requires later steps and real operational evidence.
