import { sql } from "drizzle-orm";
import { sqliteTable, text, integer, index, uniqueIndex, check, primaryKey, foreignKey, type SQLiteTableExtraConfigValue } from "drizzle-orm/sqlite-core";
export const audits = sqliteTable("audits", {
  id: text("id").primaryKey(), domain: text("domain").notNull(),
  report: text("report").notNull(), createdAt: integer("created_at").notNull(),
}, t => [index("audits_domain_created_idx").on(t.domain,t.createdAt)]);
export const inquiries = sqliteTable("inquiries", {
  id: text("id").primaryKey(), kind: text("kind").notNull(), name: text("name").notNull(),
  email: text("email").notNull(), website: text("website").notNull(),
  message: text("message").notNull(), reportId: text("report_id"),
  consentVersion: text("consent_version").notNull(), status: text("status").notNull().default("new"),
  createdAt: integer("created_at").notNull(),
},t=>[index("inquiries_status_created_idx").on(t.status,t.createdAt)]);
export const usage = sqliteTable("usage", {key:text("key").primaryKey(),count:integer("count").notNull(),expiresAt:integer("expires_at").notNull()});

// Additive first slice of the approved model. Legacy exploratory tables above
// remain untouched; cm_ avoids silently repurposing their existing records.
export const operators = sqliteTable("cm_operators", {
  id: text("id").primaryKey(), identityIssuer: text("identity_issuer").notNull(),
  identitySubject: text("identity_subject").notNull(), displayName: text("display_name").notNull(),
  active: integer("active").notNull().default(0), version: integer("version").notNull().default(1),
  createdAt: integer("created_at").notNull(), updatedAt: integer("updated_at").notNull(),
}, t => [uniqueIndex("cm_operator_identity").on(t.identityIssuer,t.identitySubject),
  check("cm_operator_active",sql`${t.active} IN (0,1)`), check("cm_operator_version",sql`${t.version} >= 1`)]);

export const publicAudits = sqliteTable("cm_public_audits", {
  id: text("id").primaryKey(), websiteOrigin: text("website_origin").notNull(),
  status: text("status").notNull(), checkedAt: integer("checked_at").notNull(),
  checkVersion: text("check_version").notNull(), findingsJson: text("findings_json").notNull(),
  limitationsJson: text("limitations_json").notNull(), expiresAt: integer("expires_at").notNull(),
}, t => [index("cm_audit_expiry").on(t.expiresAt),
  check("cm_audit_status",sql`${t.status} IN ('complete','partial')`),
  check("cm_audit_json",sql`json_valid(${t.findingsJson}) AND json_valid(${t.limitationsJson})`),
  check("cm_audit_retention",sql`${t.expiresAt} = ${t.checkedAt} + 7776000000`)]);

export const consentVersions = sqliteTable("cm_consent_versions", {
  id: text("id").primaryKey(), purpose: text("purpose").notNull(), text: text("text").notNull(),
  textDigest: text("text_digest").notNull(), publishedAt: integer("published_at").notNull(),
  retiredAt: integer("retired_at"),
}, t => [check("cm_consent_purpose",sql`${t.purpose} = 'inquiry_handling'`)]);

export const customerInquiries = sqliteTable("cm_inquiries", {
  id: text("id").primaryKey(), receiptId: text("receipt_id").notNull(),
  name: text("name").notNull(), email: text("email").notNull(), websiteOrigin: text("website_origin").notNull(),
  challenge: text("challenge").notNull(), auditId: text("audit_id").references(()=>publicAudits.id,{onDelete:"set null"}),
  consentVersionId: text("consent_version_id").notNull().references(()=>consentVersions.id),
  consentAcceptedAt: integer("consent_accepted_at").notNull(), status: text("status").notNull().default("new"),
  version: integer("version").notNull().default(1), createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(), lastMeaningfulActivityAt: integer("last_meaningful_activity_at").notNull(),
}, t => [uniqueIndex("cm_inquiry_receipt").on(t.receiptId), index("cm_inquiry_created").on(t.createdAt,t.id),
  index("cm_inquiry_status_created").on(t.status,t.createdAt,t.id),
  index("cm_inquiry_retention").on(t.lastMeaningfulActivityAt), index("cm_inquiry_audit").on(t.auditId),
  check("cm_inquiry_status",sql`${t.status} IN ('new','qualified','not_fit','converted')`),
  check("cm_inquiry_version",sql`${t.version} >= 1`),
  check("cm_inquiry_text_bounds",sql`length(${t.name}) BETWEEN 1 AND 120 AND length(${t.email}) BETWEEN 3 AND 254 AND length(${t.challenge}) BETWEEN 1 AND 2000`)]);

export const idempotencyRecords = sqliteTable("cm_idempotency_records", {
  id: text("id").primaryKey(), scope: text("scope").notNull(), keyDigest: text("key_digest").notNull(),
  requestFingerprint: text("request_fingerprint").notNull(), state: text("state").notNull(),
  leaseGeneration: integer("lease_generation").notNull(), leaseUntil: integer("lease_until").notNull(),
  resourceType: text("resource_type"), resourceId: text("resource_id"), responseStatus: integer("response_status"),
  responseJson: text("response_json"), createdAt: integer("created_at").notNull(), expiresAt: integer("expires_at").notNull(),
}, t => [uniqueIndex("cm_idem_scope_key").on(t.scope,t.keyDigest), index("cm_idem_expiry").on(t.expiresAt),
  check("cm_idem_state",sql`${t.state} IN ('reserved','completed','retryable')`),
  check("cm_idem_generation",sql`${t.leaseGeneration} >= 1`),
  check("cm_idem_completed",sql`${t.state} != 'completed' OR (${t.responseStatus} IS NOT NULL AND ${t.responseJson} IS NOT NULL AND json_valid(${t.responseJson}))`),
  check("cm_idem_retention",sql`${t.expiresAt} = ${t.createdAt} + 86400000`)]);

export const rateLimitBuckets = sqliteTable("cm_rate_limit_buckets", {
  rule: text("rule").notNull(), subjectDigest: text("subject_digest").notNull(),
  windowStart: integer("window_start").notNull(), windowEnd: integer("window_end").notNull(),
  count: integer("count").notNull(), expiresAt: integer("expires_at").notNull(),
}, t => [primaryKey({columns:[t.rule,t.subjectDigest,t.windowStart]}), index("cm_rate_expiry").on(t.expiresAt),
  check("cm_rate_count",sql`${t.count} >= 0`),
  check("cm_rate_window",sql`${t.windowEnd} > ${t.windowStart} AND ${t.expiresAt} >= ${t.windowEnd} AND ${t.expiresAt} <= ${t.windowEnd} + 86400000`)]);

export const activityEvents = sqliteTable("cm_activity_events", {
  id: text("id").primaryKey(), operatorId: text("operator_id").references(()=>operators.id),
  action: text("action").notNull(), resourceType: text("resource_type").notNull(), resourceId: text("resource_id").notNull(),
  pilotId: text("pilot_id"), occurredAt: integer("occurred_at").notNull(), requestId: text("request_id").notNull(),
  metadataJson: text("metadata_json").notNull(),
}, t => [index("cm_activity_resource").on(t.resourceType,t.resourceId,t.occurredAt),
  index("cm_activity_pilot").on(t.pilotId,t.occurredAt,t.id),
  check("cm_activity_metadata",sql`json_valid(${t.metadataJson})`),
  check("cm_mutation_guard",sql`${t.action} != 'mutation_assertion' OR coalesce(json_type(${t.metadataJson}, '$.guardPassed') = 'integer' AND json_extract(${t.metadataJson}, '$.guardPassed') = 1, 0)`)]);

export const inquiryNotes = sqliteTable("cm_inquiry_notes", {
  id: text("id").primaryKey(), inquiryId: text("inquiry_id").notNull().references(()=>customerInquiries.id),
  note: text("note").notNull(), supersedesNoteId: text("supersedes_note_id"),
  createdAt: integer("created_at").notNull(), createdByOperatorId: text("created_by_operator_id").notNull().references(()=>operators.id),
}, (t):SQLiteTableExtraConfigValue[] => [
  uniqueIndex("cm_note_parent_id").on(t.inquiryId,t.id), uniqueIndex("cm_note_successor").on(t.supersedesNoteId),
  index("cm_note_inquiry_time").on(t.inquiryId,t.createdAt,t.id),
  foreignKey({columns:[t.inquiryId,t.supersedesNoteId],foreignColumns:[inquiryNotes.inquiryId,inquiryNotes.id]}),
  check("cm_note_length",sql`length(${t.note}) BETWEEN 1 AND 4000`),
  check("cm_note_not_self",sql`${t.supersedesNoteId} IS NULL OR ${t.supersedesNoteId} != ${t.id}`),
]);

export const pilots = sqliteTable("cm_pilots", {
  id: text("id").primaryKey(), inquiryId: text("inquiry_id").notNull().references(()=>customerInquiries.id),
  customerName: text("customer_name").notNull(), websiteOrigin: text("website_origin").notNull(), scopeSummary: text("scope_summary").notNull(),
  status: text("status").notNull().default("draft"), activeAgreementId: text("active_agreement_id"), currentQuestionSetId: text("current_question_set_id"),
  questionSetVersion: integer("question_set_version").notNull().default(0), version: integer("version").notNull().default(1),
  closedAt: integer("closed_at"), createdAt: integer("created_at").notNull(), updatedAt: integer("updated_at").notNull(),
  createdByOperatorId: text("created_by_operator_id").notNull().references(()=>operators.id),
}, (t):SQLiteTableExtraConfigValue[] => [
  index("cm_pilot_created").on(t.createdAt,t.id),index("cm_pilot_status_created").on(t.status,t.createdAt,t.id),
  index("cm_pilot_inquiry").on(t.inquiryId,t.createdAt,t.id),index("cm_pilot_closed").on(t.closedAt),
  foreignKey({columns:[t.id,t.activeAgreementId],foreignColumns:[pilotAgreements.pilotId,pilotAgreements.id]}),
  foreignKey({columns:[t.id,t.currentQuestionSetId],foreignColumns:[questionSets.pilotId,questionSets.id]}),
  check("cm_pilot_status",sql`${t.status} IN ('draft','active','completed','cancelled')`),
  check("cm_pilot_version",sql`${t.version} >= 1 AND ${t.questionSetVersion} >= 0`),
  check("cm_pilot_closure",sql`(${t.status} IN ('completed','cancelled') AND ${t.closedAt} IS NOT NULL) OR (${t.status} IN ('draft','active') AND ${t.closedAt} IS NULL)`),
  check("cm_pilot_active_pointers",sql`${t.status} != 'active' OR (${t.activeAgreementId} IS NOT NULL AND ${t.currentQuestionSetId} IS NOT NULL)`),
]);

export const pilotAgreements = sqliteTable("cm_pilot_agreements", {
  id: text("id").primaryKey(), pilotId: text("pilot_id").notNull().references(()=>pilots.id), revision: integer("revision").notNull(),
  scopeReference: text("scope_reference").notNull(), accessArrangementReference: text("access_arrangement_reference").notNull(),
  paymentArrangementReference: text("payment_arrangement_reference").notNull(), agreedStartDate: text("agreed_start_date").notNull(),
  confirmedBy: text("confirmed_by").notNull(), confirmedAt: integer("confirmed_at").notNull(),
  createdAt: integer("created_at").notNull(), createdByOperatorId: text("created_by_operator_id").notNull().references(()=>operators.id),
}, (t):SQLiteTableExtraConfigValue[] => [uniqueIndex("cm_agreement_pilot_revision").on(t.pilotId,t.revision),
  uniqueIndex("cm_agreement_pilot_id").on(t.pilotId,t.id),check("cm_agreement_revision",sql`${t.revision} >= 1`)]);

export const questionSets = sqliteTable("cm_question_set_revisions", {
  id: text("id").primaryKey(), pilotId: text("pilot_id").notNull().references(()=>pilots.id), revision: integer("revision").notNull(),
  agreementStatus: text("agreement_status").notNull(), agreedBy: text("agreed_by"), agreedAt: integer("agreed_at"), agreementReference: text("agreement_reference"),
  createdAt: integer("created_at").notNull(), createdByOperatorId: text("created_by_operator_id").notNull().references(()=>operators.id),
}, (t):SQLiteTableExtraConfigValue[] => [uniqueIndex("cm_question_set_revision").on(t.pilotId,t.revision),
  uniqueIndex("cm_question_set_parent_id").on(t.pilotId,t.id),check("cm_question_set_revision_positive",sql`${t.revision} >= 1`),
  check("cm_question_set_agreement",sql`(${t.agreementStatus} = 'draft' AND ${t.agreedBy} IS NULL AND ${t.agreedAt} IS NULL AND ${t.agreementReference} IS NULL) OR (${t.agreementStatus} = 'agreed' AND ${t.agreedBy} IS NOT NULL AND length(${t.agreedBy}) > 0 AND ${t.agreedAt} IS NOT NULL AND ${t.agreementReference} IS NOT NULL AND length(${t.agreementReference}) > 0)`),
]);

export const questionItems = sqliteTable("cm_question_items", {
  pilotId: text("pilot_id").notNull(),questionSetId: text("question_set_id").notNull(),questionId: text("question_id").notNull(),
  position: integer("position").notNull(),text: text("text").notNull(),intent: text("intent").notNull(),language: text("language").notNull(),
  market: text("market").notNull(),researchNotes: text("research_notes").notNull(),
}, t => [primaryKey({columns:[t.pilotId,t.questionSetId,t.questionId]}),uniqueIndex("cm_question_position").on(t.questionSetId,t.position),
  foreignKey({columns:[t.pilotId,t.questionSetId],foreignColumns:[questionSets.pilotId,questionSets.id]}),
  check("cm_question_position_range",sql`${t.position} BETWEEN 1 AND 25`),check("cm_question_text",sql`length(${t.text}) BETWEEN 1 AND 1000`),
]);

export const observations = sqliteTable("cm_observations", {
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),questionSetId:text("question_set_id").notNull(),questionId:text("question_id").notNull(),
  promptText:text("prompt_text").notNull(),platform:text("platform").notNull(),model:text("model"),collectionMethod:text("collection_method").notNull(),
  searchMode:text("search_mode").notNull(),language:text("language").notNull(),market:text("market").notNull(),observedAt:integer("observed_at").notNull(),
  runStatus:text("run_status").notNull(),sourceReference:text("source_reference").notNull(),responseText:text("response_text"),
  mentioned:integer("mentioned"),recommended:integer("recommended"),cited:integer("cited"),failureReason:text("failure_reason"),
  supersedesId:text("supersedes_id"),correctionReason:text("correction_reason"),responsePurgedAt:integer("response_purged_at"),
  createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_observation_parent_id").on(t.pilotId,t.id),uniqueIndex("cm_observation_series_id").on(t.pilotId,t.questionSetId,t.questionId,t.id),
  uniqueIndex("cm_observation_successor").on(t.supersedesId),index("cm_observation_time").on(t.pilotId,t.observedAt,t.id),
  index("cm_observation_platform_time").on(t.pilotId,t.platform,t.observedAt,t.id),index("cm_observation_question_time").on(t.pilotId,t.questionId,t.observedAt,t.id),
  foreignKey({columns:[t.pilotId,t.questionSetId,t.questionId],foreignColumns:[questionItems.pilotId,questionItems.questionSetId,questionItems.questionId]}),
  foreignKey({columns:[t.pilotId,t.questionSetId,t.questionId,t.supersedesId],foreignColumns:[observations.pilotId,observations.questionSetId,observations.questionId,observations.id]}),
  check("cm_observation_method",sql`${t.collectionMethod} IN ('manual_ui','manual_api_record')`),
  check("cm_observation_status",sql`${t.runStatus} IN ('success','failed','unavailable')`),
  check("cm_observation_assessments",sql`(${t.mentioned} IS NULL OR ${t.mentioned} IN (0,1)) AND (${t.recommended} IS NULL OR ${t.recommended} IN (0,1)) AND (${t.cited} IS NULL OR ${t.cited} IN (0,1))`),
  check("cm_observation_failed_unknown",sql`${t.runStatus} = 'success' OR (${t.mentioned} IS NULL AND ${t.recommended} IS NULL AND ${t.cited} IS NULL AND ${t.failureReason} IS NOT NULL AND length(${t.failureReason}) > 0)`),
  check("cm_observation_payload_bound",sql`${t.responseText} IS NULL OR length(CAST(${t.responseText} AS BLOB)) <= 65536`),
  check("cm_observation_correction",sql`(${t.supersedesId} IS NULL AND ${t.correctionReason} IS NULL) OR (${t.supersedesId} IS NOT NULL AND ${t.supersedesId} != ${t.id} AND ${t.correctionReason} IS NOT NULL AND length(${t.correctionReason}) > 0)`),
]);
export const observationCitations=sqliteTable("cm_observation_citations",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),observationId:text("observation_id").notNull(),position:integer("position").notNull(),url:text("url").notNull(),label:text("label"),
},t=>[uniqueIndex("cm_citation_position").on(t.observationId,t.position),foreignKey({columns:[t.pilotId,t.observationId],foreignColumns:[observations.pilotId,observations.id]}),check("cm_citation_position_positive",sql`${t.position} > 0`)]);

export const improvements=sqliteTable("cm_improvements",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull().references(()=>pilots.id),slot:integer("slot").notNull(),currentRevisionId:text("current_revision_id"),version:integer("version").notNull().default(1),
  createdAt:integer("created_at").notNull(),updatedAt:integer("updated_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_improvement_slot").on(t.pilotId,t.slot),uniqueIndex("cm_improvement_parent_id").on(t.pilotId,t.id),
  foreignKey({columns:[t.pilotId,t.id,t.currentRevisionId],foreignColumns:[improvementRevisions.pilotId,improvementRevisions.improvementId,improvementRevisions.id]}),
  check("cm_improvement_slot_range",sql`${t.slot} BETWEEN 1 AND 3`),check("cm_improvement_version",sql`${t.version} >= 1`),
]);
export const improvementRevisions=sqliteTable("cm_improvement_revisions",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),improvementId:text("improvement_id").notNull(),revision:integer("revision").notNull(),
  pageUrl:text("page_url").notNull(),rationale:text("rationale").notNull(),proposedChange:text("proposed_change").notNull(),
  createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_improvement_revision").on(t.improvementId,t.revision),uniqueIndex("cm_revision_parent_id").on(t.pilotId,t.id),uniqueIndex("cm_revision_container_id").on(t.pilotId,t.improvementId,t.id),
  foreignKey({columns:[t.pilotId,t.improvementId],foreignColumns:[improvements.pilotId,improvements.id]}),check("cm_revision_positive",sql`${t.revision} >= 1`),
]);
export const changeApprovals=sqliteTable("cm_change_approvals",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),improvementRevisionId:text("improvement_revision_id").notNull(),
  customerApprover:text("customer_approver").notNull(),approvedAt:integer("approved_at").notNull(),evidenceReference:text("evidence_reference").notNull(),
  supersedesId:text("supersedes_id"),correctionReason:text("correction_reason"),createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_approval_revision_id").on(t.pilotId,t.improvementRevisionId,t.id),uniqueIndex("cm_approval_successor").on(t.supersedesId),
  foreignKey({columns:[t.pilotId,t.improvementRevisionId],foreignColumns:[improvementRevisions.pilotId,improvementRevisions.id]}),
  foreignKey({columns:[t.pilotId,t.improvementRevisionId,t.supersedesId],foreignColumns:[changeApprovals.pilotId,changeApprovals.improvementRevisionId,changeApprovals.id]}),
  check("cm_approval_correction",sql`(${t.supersedesId} IS NULL AND ${t.correctionReason} IS NULL) OR (${t.supersedesId} IS NOT NULL AND ${t.supersedesId} != ${t.id} AND ${t.correctionReason} IS NOT NULL AND length(${t.correctionReason}) > 0)`),
]);
export const changePublications=sqliteTable("cm_change_publications",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),improvementRevisionId:text("improvement_revision_id").notNull(),approvalId:text("approval_id").notNull(),
  publishedAt:integer("published_at").notNull(),evidenceReference:text("evidence_reference").notNull(),supersedesId:text("supersedes_id"),correctionReason:text("correction_reason"),
  createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_publication_revision_id").on(t.pilotId,t.improvementRevisionId,t.id),uniqueIndex("cm_publication_successor").on(t.supersedesId),
  foreignKey({columns:[t.pilotId,t.improvementRevisionId,t.approvalId],foreignColumns:[changeApprovals.pilotId,changeApprovals.improvementRevisionId,changeApprovals.id]}),
  foreignKey({columns:[t.pilotId,t.improvementRevisionId,t.supersedesId],foreignColumns:[changePublications.pilotId,changePublications.improvementRevisionId,changePublications.id]}),
  check("cm_publication_correction",sql`(${t.supersedesId} IS NULL AND ${t.correctionReason} IS NULL) OR (${t.supersedesId} IS NOT NULL AND ${t.supersedesId} != ${t.id} AND ${t.correctionReason} IS NOT NULL AND length(${t.correctionReason}) > 0)`),
]);
export const outcomes=sqliteTable("cm_outcomes",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull().references(()=>pilots.id),periodStart:integer("period_start").notNull(),periodEnd:integer("period_end").notNull(),
  metric:text("metric").notNull(),value:integer("value"),sourceReference:text("source_reference").notNull(),method:text("method").notNull(),definition:text("definition").notNull(),limitations:text("limitations").notNull(),
  missingReason:text("missing_reason"),supersedesId:text("supersedes_id"),correctionReason:text("correction_reason"),
  createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  index("cm_outcome_period").on(t.pilotId,t.periodStart,t.id),uniqueIndex("cm_outcome_successor").on(t.supersedesId),
  uniqueIndex("cm_outcome_series_id").on(t.pilotId,t.metric,t.periodStart,t.periodEnd,t.sourceReference,t.id),
  foreignKey({columns:[t.pilotId,t.metric,t.periodStart,t.periodEnd,t.sourceReference,t.supersedesId],foreignColumns:[outcomes.pilotId,outcomes.metric,outcomes.periodStart,outcomes.periodEnd,outcomes.sourceReference,outcomes.id]}),
  check("cm_outcome_period_valid",sql`${t.periodEnd} > ${t.periodStart}`),check("cm_outcome_metric",sql`${t.metric} IN ('ai_referral_visits','qualified_leads')`),
  check("cm_outcome_value",sql`(${t.value} IS NULL AND ${t.missingReason} IS NOT NULL AND length(${t.missingReason}) > 0) OR (typeof(${t.value}) = 'integer' AND ${t.value} >= 0 AND ${t.missingReason} IS NULL)`),
  check("cm_outcome_correction",sql`(${t.supersedesId} IS NULL AND ${t.correctionReason} IS NULL) OR (${t.supersedesId} IS NOT NULL AND ${t.supersedesId} != ${t.id} AND ${t.correctionReason} IS NOT NULL AND length(${t.correctionReason}) > 0)`),
]);

export const reportSnapshots=sqliteTable("cm_report_snapshots",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull().references(()=>pilots.id),kind:text("kind").notNull(),
  periodStart:integer("period_start").notNull(),periodEnd:integer("period_end").notNull(),snapshotVersion:integer("snapshot_version").notNull().default(1),
  projectionSchemaVersion:integer("projection_schema_version").notNull(),publicProjectionJson:text("public_projection_json").notNull(),
  privateEvidenceManifestJson:text("private_evidence_manifest_json").notNull(),contentDigest:text("content_digest").notNull(),correctsReportId:text("corrects_report_id"),
  createdAt:integer("created_at").notNull(),createdByOperatorId:text("created_by_operator_id").notNull().references(()=>operators.id),
},(t):SQLiteTableExtraConfigValue[]=>[
  uniqueIndex("cm_report_parent_id").on(t.pilotId,t.id),uniqueIndex("cm_report_review_digest").on(t.pilotId,t.id,t.contentDigest),
  uniqueIndex("cm_report_successor").on(t.correctsReportId),index("cm_report_created").on(t.pilotId,t.createdAt,t.id),
  foreignKey({columns:[t.pilotId,t.correctsReportId],foreignColumns:[reportSnapshots.pilotId,reportSnapshots.id]}),
  check("cm_report_kind",sql`${t.kind} IN ('weekly','final')`),check("cm_report_period",sql`${t.periodEnd} > ${t.periodStart}`),
  check("cm_report_version",sql`${t.snapshotVersion}=1 AND ${t.projectionSchemaVersion}=1`),
  check("cm_report_json",sql`json_valid(${t.publicProjectionJson}) AND json_valid(${t.privateEvidenceManifestJson})`),
  check("cm_report_bound",sql`length(CAST(${t.publicProjectionJson} AS BLOB)) <= 1048576 AND length(CAST(${t.privateEvidenceManifestJson} AS BLOB)) <= 1048576`),
  check("cm_report_not_self",sql`${t.correctsReportId} IS NULL OR ${t.correctsReportId} != ${t.id}`),
]);
export const reportShares=sqliteTable("cm_report_shares",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),reportId:text("report_id").notNull(),tokenHash:text("token_hash").notNull(),
  createdAt:integer("created_at").notNull(),expiresAt:integer("expires_at").notNull(),reviewedByOperatorId:text("reviewed_by_operator_id").notNull().references(()=>operators.id),
  reviewedContentDigest:text("reviewed_content_digest").notNull(),revokedAt:integer("revoked_at"),revokedByOperatorId:text("revoked_by_operator_id").references(()=>operators.id),
},t=>[
  uniqueIndex("cm_share_token").on(t.tokenHash),uniqueIndex("cm_share_parent_id").on(t.pilotId,t.reportId,t.id),index("cm_share_report_created").on(t.reportId,t.createdAt,t.id),
  foreignKey({columns:[t.pilotId,t.reportId,t.reviewedContentDigest],foreignColumns:[reportSnapshots.pilotId,reportSnapshots.id,reportSnapshots.contentDigest]}),
  check("cm_share_seven_days",sql`${t.expiresAt}=${t.createdAt}+604800000`),
  check("cm_share_revocation",sql`(${t.revokedAt} IS NULL AND ${t.revokedByOperatorId} IS NULL) OR (${t.revokedAt}>=${t.createdAt} AND ${t.revokedByOperatorId} IS NOT NULL)`),
]);
export const reportSessions=sqliteTable("cm_report_sessions",{
  id:text("id").primaryKey(),pilotId:text("pilot_id").notNull(),reportId:text("report_id").notNull(),shareId:text("share_id").notNull(),
  sessionHash:text("session_hash").notNull(),createdAt:integer("created_at").notNull(),expiresAt:integer("expires_at").notNull(),revokedAt:integer("revoked_at"),
},t=>[
  uniqueIndex("cm_session_hash").on(t.sessionHash),index("cm_session_share").on(t.shareId),index("cm_session_report").on(t.reportId),index("cm_session_expiry").on(t.expiresAt),
  foreignKey({columns:[t.pilotId,t.reportId,t.shareId],foreignColumns:[reportShares.pilotId,reportShares.reportId,reportShares.id]}),
  check("cm_session_lifetime",sql`${t.expiresAt}>${t.createdAt} AND ${t.expiresAt}<=${t.createdAt}+86400000`),
  check("cm_session_revocation",sql`${t.revokedAt} IS NULL OR ${t.revokedAt}>=${t.createdAt}`),
]);
export const deletionRecords=sqliteTable("cm_deletion_records",{
  id:text("id").primaryKey(),scopeType:text("scope_type").notNull(),scopeId:text("scope_id").notNull(),reasonCode:text("reason_code").notNull(),
  requestedAt:integer("requested_at").notNull(),authorizedBy:text("authorized_by"),state:text("state").notNull(),completedAt:integer("completed_at"),recoveryUntil:integer("recovery_until").notNull(),
},t=>[
  index("cm_deletion_scope").on(t.scopeType,t.scopeId,t.state),index("cm_deletion_recovery").on(t.recoveryUntil),
  check("cm_deletion_scope_type",sql`${t.scopeType} IN ('inquiry','pilot','report','audit')`),
  check("cm_deletion_state",sql`${t.state} IN ('requested','authorized','in_progress','completed','failed')`),
  check("cm_deletion_completion",sql`(${t.state}='completed' AND ${t.completedAt} IS NOT NULL) OR (${t.state}!='completed' AND ${t.completedAt} IS NULL)`),
  check("cm_deletion_recovery_time",sql`${t.recoveryUntil}>=${t.requestedAt}`),
]);
