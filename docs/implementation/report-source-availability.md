# Current source availability for saved reports

Updated 2026-09-23. Implemented under DEC-012 as the approved private source-availability behavior. No schema migration, dependency change, new public endpoint, provider activation or deployment.

## Operator workflow

Opening a saved report now returns a separate `sourceAvailability` object alongside its frozen customer snapshot and private evidence manifest. The operator can open **Private evidence status — excluded from the customer view**, inspect each selected source and explicitly refresh its status.

The status has a check timestamp and distinguishes:

- Retained observation metadata, including whether later evidence corrected it.
- Raw response/citation retention still open, expired with physical cleanup pending, or physically marked purged. An open window does not assert that raw text was ever recorded.
- Retained current versus historical improvement revisions.
- Retained versus corrected outcome records.
- Retained, expired, authorized-for-erasure or missing audit findings.
- Missing source records without inventing a reason for their absence.

The saved projection, selected-source IDs, source digests and report content digest are never rewritten by this check. Historical findings remain historical even if the inquiry later points to another audit. A status refresh is not a recalculation of the original metrics or cryptographic verification of each source digest.

On a successful status refresh, the same report/share component remains mounted, preserving an already displayed one-time link. A failed refresh clears the selected report instead of presenting its previous status as newly verified; the report can be selected again from the list. No browser storage or automatic link issuance is introduced.

## Access and implementation boundaries

- The existing operator API authentication and resource access checks apply. Pilot retention is checked before reading the report.
- Manifest selections are validated and bounded before source queries. Observation, improvement and outcome lookups include the pilot ID; a source belonging to another pilot is treated as unavailable.
- Selected observation IDs are read in chunks of 40. Independent source categories are loaded in parallel. These reads fetch status metadata, not raw model responses or citations.
- Audit IDs come from the trusted saved manifest whose selection was validated at report creation. Current audit findings are inspected server-side only to identify whether selected finding IDs still exist; their content is not added to the status response.
- Malformed/unsupported manifests or unreadable audit metadata fail with an unavailable response, not invented green status.
- Customer bearer/cookie reads continue to return only the frozen customer projection. They do not invoke private source-status reads or return the private manifest/status object.
- The UI's check timestamp is informational, not a continuously refreshed access guarantee. These changes do not recall content already delivered or certify atomic source-state consistency across all separate reads.

Sites/Next guidance kept the queries server-side and passed only plain serialized status data to the client. The original customer renderer and public fictional demos are unchanged.

## Verification

Full local suite: **77 tests passed, zero failures** on bundled Node v24.19.0 with disposable Miniflare databases. Type checking and production build passed.

Coverage confirms source correction labels, same-pilot isolation, invalid-manifest rejection, expired/deleted audit status, raw-evidence expiry then physical purge, unchanged snapshot/manifest/digest after purge, and exclusion of private availability from shared reports. The lost-issuance-acknowledgment test now injects its failure after a share has actually committed, rather than after any database batch: source-status lookups add read-only batches before issuance.

No new browser walkthrough was performed in the original source-status slice. The subsequent [report-builder verification](report-builder-reconciliation.md) opened/refreshed the panel and checked historical-revision and audit labels in the synthetic browser harness. Broader status/error acceptance remains. Test cleanup removed only disposable synthetic data. No customer source or existing database was modified.

## Remaining reporting work

- Historical/audit selectors and in-memory draft/save reconciliation are now implemented; see [verification and limitations](report-builder-reconciliation.md).
- Machine-readable OpenAPI and complete browser/accessibility acceptance.
- Provider-specific readiness, recovery coordination and business launch inputs recorded in the approval/implementation documents.
