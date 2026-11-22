CREATE TABLE `cm_change_approvals` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`improvement_revision_id` text NOT NULL,
	`customer_approver` text NOT NULL,
	`approved_at` integer NOT NULL,
	`evidence_reference` text NOT NULL,
	`supersedes_id` text,
	`correction_reason` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`improvement_revision_id`) REFERENCES `cm_improvement_revisions`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`improvement_revision_id`,`supersedes_id`) REFERENCES `cm_change_approvals`(`pilot_id`,`improvement_revision_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_approval_correction" CHECK(("cm_change_approvals"."supersedes_id" IS NULL AND "cm_change_approvals"."correction_reason" IS NULL) OR ("cm_change_approvals"."supersedes_id" IS NOT NULL AND "cm_change_approvals"."supersedes_id" != "cm_change_approvals"."id" AND "cm_change_approvals"."correction_reason" IS NOT NULL AND length("cm_change_approvals"."correction_reason") > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_approval_revision_id` ON `cm_change_approvals` (`pilot_id`,`improvement_revision_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_approval_successor` ON `cm_change_approvals` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `cm_change_publications` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`improvement_revision_id` text NOT NULL,
	`approval_id` text NOT NULL,
	`published_at` integer NOT NULL,
	`evidence_reference` text NOT NULL,
	`supersedes_id` text,
	`correction_reason` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`improvement_revision_id`,`approval_id`) REFERENCES `cm_change_approvals`(`pilot_id`,`improvement_revision_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`improvement_revision_id`,`supersedes_id`) REFERENCES `cm_change_publications`(`pilot_id`,`improvement_revision_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_publication_correction" CHECK(("cm_change_publications"."supersedes_id" IS NULL AND "cm_change_publications"."correction_reason" IS NULL) OR ("cm_change_publications"."supersedes_id" IS NOT NULL AND "cm_change_publications"."supersedes_id" != "cm_change_publications"."id" AND "cm_change_publications"."correction_reason" IS NOT NULL AND length("cm_change_publications"."correction_reason") > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_publication_revision_id` ON `cm_change_publications` (`pilot_id`,`improvement_revision_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_publication_successor` ON `cm_change_publications` (`supersedes_id`);--> statement-breakpoint
CREATE TABLE `cm_improvement_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`improvement_id` text NOT NULL,
	`revision` integer NOT NULL,
	`page_url` text NOT NULL,
	`rationale` text NOT NULL,
	`proposed_change` text NOT NULL,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`improvement_id`) REFERENCES `cm_improvements`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_revision_positive" CHECK("cm_improvement_revisions"."revision" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_improvement_revision` ON `cm_improvement_revisions` (`improvement_id`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_revision_parent_id` ON `cm_improvement_revisions` (`pilot_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_revision_container_id` ON `cm_improvement_revisions` (`pilot_id`,`improvement_id`,`id`);--> statement-breakpoint
CREATE TABLE `cm_improvements` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`slot` integer NOT NULL,
	`current_revision_id` text,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`pilot_id`) REFERENCES `cm_pilots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`id`,`current_revision_id`) REFERENCES `cm_improvement_revisions`(`pilot_id`,`improvement_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_improvement_slot_range" CHECK("cm_improvements"."slot" BETWEEN 1 AND 3),
	CONSTRAINT "cm_improvement_version" CHECK("cm_improvements"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_improvement_slot` ON `cm_improvements` (`pilot_id`,`slot`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_improvement_parent_id` ON `cm_improvements` (`pilot_id`,`id`);--> statement-breakpoint
CREATE TABLE `cm_observation_citations` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`observation_id` text NOT NULL,
	`position` integer NOT NULL,
	`url` text NOT NULL,
	`label` text,
	FOREIGN KEY (`pilot_id`,`observation_id`) REFERENCES `cm_observations`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_citation_position_positive" CHECK("cm_observation_citations"."position" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_citation_position` ON `cm_observation_citations` (`observation_id`,`position`);--> statement-breakpoint
CREATE TABLE `cm_observations` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`question_set_id` text NOT NULL,
	`question_id` text NOT NULL,
	`prompt_text` text NOT NULL,
	`platform` text NOT NULL,
	`model` text,
	`collection_method` text NOT NULL,
	`search_mode` text NOT NULL,
	`language` text NOT NULL,
	`market` text NOT NULL,
	`observed_at` integer NOT NULL,
	`run_status` text NOT NULL,
	`source_reference` text NOT NULL,
	`response_text` text,
	`mentioned` integer,
	`recommended` integer,
	`cited` integer,
	`failure_reason` text,
	`supersedes_id` text,
	`correction_reason` text,
	`response_purged_at` integer,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`question_set_id`,`question_id`) REFERENCES `cm_question_items`(`pilot_id`,`question_set_id`,`question_id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`question_set_id`,`question_id`,`supersedes_id`) REFERENCES `cm_observations`(`pilot_id`,`question_set_id`,`question_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_observation_method" CHECK("cm_observations"."collection_method" IN ('manual_ui','manual_api_record')),
	CONSTRAINT "cm_observation_status" CHECK("cm_observations"."run_status" IN ('success','failed','unavailable')),
	CONSTRAINT "cm_observation_assessments" CHECK(("cm_observations"."mentioned" IS NULL OR "cm_observations"."mentioned" IN (0,1)) AND ("cm_observations"."recommended" IS NULL OR "cm_observations"."recommended" IN (0,1)) AND ("cm_observations"."cited" IS NULL OR "cm_observations"."cited" IN (0,1))),
	CONSTRAINT "cm_observation_failed_unknown" CHECK("cm_observations"."run_status" = 'success' OR ("cm_observations"."mentioned" IS NULL AND "cm_observations"."recommended" IS NULL AND "cm_observations"."cited" IS NULL AND "cm_observations"."failure_reason" IS NOT NULL AND length("cm_observations"."failure_reason") > 0)),
	CONSTRAINT "cm_observation_payload_bound" CHECK("cm_observations"."response_text" IS NULL OR length(CAST("cm_observations"."response_text" AS BLOB)) <= 65536),
	CONSTRAINT "cm_observation_correction" CHECK(("cm_observations"."supersedes_id" IS NULL AND "cm_observations"."correction_reason" IS NULL) OR ("cm_observations"."supersedes_id" IS NOT NULL AND "cm_observations"."supersedes_id" != "cm_observations"."id" AND "cm_observations"."correction_reason" IS NOT NULL AND length("cm_observations"."correction_reason") > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_observation_parent_id` ON `cm_observations` (`pilot_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_observation_series_id` ON `cm_observations` (`pilot_id`,`question_set_id`,`question_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_observation_successor` ON `cm_observations` (`supersedes_id`);--> statement-breakpoint
CREATE INDEX `cm_observation_time` ON `cm_observations` (`pilot_id`,`observed_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_observation_platform_time` ON `cm_observations` (`pilot_id`,`platform`,`observed_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_observation_question_time` ON `cm_observations` (`pilot_id`,`question_id`,`observed_at`,`id`);--> statement-breakpoint
CREATE TABLE `cm_outcomes` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`metric` text NOT NULL,
	`value` integer,
	`source_reference` text NOT NULL,
	`method` text NOT NULL,
	`definition` text NOT NULL,
	`limitations` text NOT NULL,
	`missing_reason` text,
	`supersedes_id` text,
	`correction_reason` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`pilot_id`) REFERENCES `cm_pilots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`metric`,`period_start`,`period_end`,`source_reference`,`supersedes_id`) REFERENCES `cm_outcomes`(`pilot_id`,`metric`,`period_start`,`period_end`,`source_reference`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_outcome_period_valid" CHECK("cm_outcomes"."period_end" > "cm_outcomes"."period_start"),
	CONSTRAINT "cm_outcome_metric" CHECK("cm_outcomes"."metric" IN ('ai_referral_visits','qualified_leads')),
	CONSTRAINT "cm_outcome_value" CHECK(("cm_outcomes"."value" IS NULL AND "cm_outcomes"."missing_reason" IS NOT NULL AND length("cm_outcomes"."missing_reason") > 0) OR (typeof("cm_outcomes"."value") = 'integer' AND "cm_outcomes"."value" >= 0 AND "cm_outcomes"."missing_reason" IS NULL)),
	CONSTRAINT "cm_outcome_correction" CHECK(("cm_outcomes"."supersedes_id" IS NULL AND "cm_outcomes"."correction_reason" IS NULL) OR ("cm_outcomes"."supersedes_id" IS NOT NULL AND "cm_outcomes"."supersedes_id" != "cm_outcomes"."id" AND "cm_outcomes"."correction_reason" IS NOT NULL AND length("cm_outcomes"."correction_reason") > 0))
);
--> statement-breakpoint
CREATE INDEX `cm_outcome_period` ON `cm_outcomes` (`pilot_id`,`period_start`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_outcome_successor` ON `cm_outcomes` (`supersedes_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_outcome_series_id` ON `cm_outcomes` (`pilot_id`,`metric`,`period_start`,`period_end`,`source_reference`,`id`);