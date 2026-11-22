# Report selection and uncertain-save reconciliation

Updated 2026-09-23 (America/Toronto). Local implementation under DEC-012; no migration, new dependency, provider activation or publication.

## Implemented behavior

- The report builder loads paginated history for each page change and lets the operator select exact historical revisions. Labels distinguish current proposals from historical revisions and preserve each revision's own approval/publication state.
- The existing authenticated `GET /api/v1/operator/pilots/{id}` response adds `reportableAudit`: either `null` or an eligible attached audit's ID, check time/version, expiry and allowlisted findings. Eligibility requires the inquiry attachment, matching website origin, unexpired retention and no authorized erasure. No live scan or raw HTML is returned. Invalid finding metadata fails closed.
- Explicit finding checkboxes populate the existing report request's `auditFindings` field. The server still revalidates all sources when saving; the selector is not authorization or a retention extension.
- Evidence refresh preserves selected off-page rows for display and preserves draft text. It does not treat cached selections as newly verified. The operator must load their evidence/history again or explicitly remove them, and review refreshed selections before a new save. Unavailable audit attachments and correction targets are also surfaced rather than silently replaced.
- Pagination merges rows by ID. Historical revision labels and customer-safe outcome source labels remain explicit. No baseline, outcome or customer result is inferred.

## Uncertain saves

A report save retains the exact serialized request and idempotency key in component memory. An uncertain response locks editing and offers **Retry exact report save**; refreshing the evidence list does not rebuild that request. No automatic retry occurs. Definitive validation/lifecycle failures unlock editing. A confirmed save records the report ID before refreshing the list/preview, so a subsequent display failure is not treated as a failed write.

The operator may instead inspect saved reports and explicitly unlock the draft after acknowledging that this does not cancel an already committed report. That action does not itself resend anything. It is not a guarantee against a later manually submitted duplicate.

Drafts and retry details are not stored in browser storage. Reloading or switching pilots discards them. The operator must inspect saved reports before submitting a new request after an uncertain save; retry-key retention remains bounded by the existing API contract. Cross-tab coordination and recovery across reloads are not implemented.

## Verification

- Full automated suite: **81 tests passed, zero failures**, using bundled Node v24.19.0 and disposable Miniflare databases.
- Type checking and the production build passed (17 routes). No production migration or deployment ran.
- Helper tests cover retaining off-page selections without falsely verifying them, deduplicating/updating paginated rows and distinguishing uncertain from definitive save failures.
- Service tests cover historical revision state across cursor pages and safe/expired audit selection. A rerun exposed a test assumption that equal-timestamp revisions would sort by revision number. The test now checks the actual stable ID tie-breaker, complete pagination and exact revision states; production ordering was not changed.

The local browser harness seeds fictional revisions/audit findings. Its optional `--lose-next-report-ack` flag replaces the first successful browser report-create response with a synthetic 503 **after** the real handler commits. This fault injection is confined to the test harness, not the production API.

Browser checks verified:

1. Selecting historical revision 1 while revision 2 is current, plus an attached fictional audit finding.
2. Refreshing evidence preserves selections and summary/limitations, blocks a new save until the historical selection is reloaded and the refreshed evidence reviewed.
3. A lost save acknowledgment locks the draft. Refreshing lists reveals the committed report but retains the exact retry action.
4. Retrying returns the saved report: the list remains at two reports (one seeded, one newly saved), with no duplicate. The customer view contains revision 1 and the chosen finding, with synthetic-data disclosures.
5. Opening and refreshing private source status shows a retained historical revision and retained audit finding separately from the customer view. No access link was issued.
6. Sampled desktop views had no framework error overlay or horizontal overflow; screenshots were inspected.

Date-time inputs were populated programmatically, so native date-picker usability is not certified. This is not full mobile, accessibility, cross-browser, concurrent-tab or hosted-identity acceptance. Sites/Next guidance kept database checks server-side and reused existing controls; the browser-verification skill guided the synthetic walkthrough.

## Remaining work

The subsequent [API-contract slice](api-contract.md) adds machine-readable OpenAPI and exercised runtime contract checks. Broader browser/accessibility acceptance, production ingress and identity, connection-safe live audits, complete operational recovery and the unresolved launch/business inputs remain. Technical checks and fictional reports do not demonstrate customer reach, recommendations, leads, revenue or paying-pilot validation.
