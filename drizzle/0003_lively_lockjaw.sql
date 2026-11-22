CREATE TABLE `cm_deletion_records` (
	`id` text PRIMARY KEY NOT NULL,
	`scope_type` text NOT NULL,
	`scope_id` text NOT NULL,
	`reason_code` text NOT NULL,
	`requested_at` integer NOT NULL,
	`authorized_by` text,
	`state` text NOT NULL,
	`completed_at` integer,
	`recovery_until` integer NOT NULL,
	CONSTRAINT "cm_deletion_scope_type" CHECK("cm_deletion_records"."scope_type" IN ('inquiry','pilot','report','audit')),
	CONSTRAINT "cm_deletion_state" CHECK("cm_deletion_records"."state" IN ('requested','authorized','in_progress','completed','failed')),
	CONSTRAINT "cm_deletion_completion" CHECK(("cm_deletion_records"."state"='completed' AND "cm_deletion_records"."completed_at" IS NOT NULL) OR ("cm_deletion_records"."state"!='completed' AND "cm_deletion_records"."completed_at" IS NULL)),
	CONSTRAINT "cm_deletion_recovery_time" CHECK("cm_deletion_records"."recovery_until">="cm_deletion_records"."requested_at")
);
--> statement-breakpoint
CREATE INDEX `cm_deletion_scope` ON `cm_deletion_records` (`scope_type`,`scope_id`,`state`);--> statement-breakpoint
CREATE INDEX `cm_deletion_recovery` ON `cm_deletion_records` (`recovery_until`);--> statement-breakpoint
CREATE TABLE `cm_report_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`report_id` text NOT NULL,
	`share_id` text NOT NULL,
	`session_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`revoked_at` integer,
	FOREIGN KEY (`pilot_id`,`report_id`,`share_id`) REFERENCES `cm_report_shares`(`pilot_id`,`report_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_session_lifetime" CHECK("cm_report_sessions"."expires_at">"cm_report_sessions"."created_at" AND "cm_report_sessions"."expires_at"<="cm_report_sessions"."created_at"+86400000),
	CONSTRAINT "cm_session_revocation" CHECK("cm_report_sessions"."revoked_at" IS NULL OR "cm_report_sessions"."revoked_at">="cm_report_sessions"."created_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_session_hash` ON `cm_report_sessions` (`session_hash`);--> statement-breakpoint
CREATE INDEX `cm_session_share` ON `cm_report_sessions` (`share_id`);--> statement-breakpoint
CREATE INDEX `cm_session_report` ON `cm_report_sessions` (`report_id`);--> statement-breakpoint
CREATE INDEX `cm_session_expiry` ON `cm_report_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cm_report_shares` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`report_id` text NOT NULL,
	`token_hash` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`reviewed_by_operator_id` text NOT NULL,
	`reviewed_content_digest` text NOT NULL,
	`revoked_at` integer,
	`revoked_by_operator_id` text,
	FOREIGN KEY (`reviewed_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`revoked_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`report_id`,`reviewed_content_digest`) REFERENCES `cm_report_snapshots`(`pilot_id`,`id`,`content_digest`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_share_seven_days" CHECK("cm_report_shares"."expires_at"="cm_report_shares"."created_at"+604800000),
	CONSTRAINT "cm_share_revocation" CHECK(("cm_report_shares"."revoked_at" IS NULL AND "cm_report_shares"."revoked_by_operator_id" IS NULL) OR ("cm_report_shares"."revoked_at">="cm_report_shares"."created_at" AND "cm_report_shares"."revoked_by_operator_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_share_token` ON `cm_report_shares` (`token_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_share_parent_id` ON `cm_report_shares` (`pilot_id`,`report_id`,`id`);--> statement-breakpoint
CREATE INDEX `cm_share_report_created` ON `cm_report_shares` (`report_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `cm_report_snapshots` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`kind` text NOT NULL,
	`period_start` integer NOT NULL,
	`period_end` integer NOT NULL,
	`snapshot_version` integer DEFAULT 1 NOT NULL,
	`projection_schema_version` integer NOT NULL,
	`public_projection_json` text NOT NULL,
	`private_evidence_manifest_json` text NOT NULL,
	`content_digest` text NOT NULL,
	`corrects_report_id` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`pilot_id`) REFERENCES `cm_pilots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`pilot_id`,`corrects_report_id`) REFERENCES `cm_report_snapshots`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_report_kind" CHECK("cm_report_snapshots"."kind" IN ('weekly','final')),
	CONSTRAINT "cm_report_period" CHECK("cm_report_snapshots"."period_end" > "cm_report_snapshots"."period_start"),
	CONSTRAINT "cm_report_version" CHECK("cm_report_snapshots"."snapshot_version"=1 AND "cm_report_snapshots"."projection_schema_version"=1),
	CONSTRAINT "cm_report_json" CHECK(json_valid("cm_report_snapshots"."public_projection_json") AND json_valid("cm_report_snapshots"."private_evidence_manifest_json")),
	CONSTRAINT "cm_report_bound" CHECK(length(CAST("cm_report_snapshots"."public_projection_json" AS BLOB)) <= 1048576 AND length(CAST("cm_report_snapshots"."private_evidence_manifest_json" AS BLOB)) <= 1048576),
	CONSTRAINT "cm_report_not_self" CHECK("cm_report_snapshots"."corrects_report_id" IS NULL OR "cm_report_snapshots"."corrects_report_id" != "cm_report_snapshots"."id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_report_parent_id` ON `cm_report_snapshots` (`pilot_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_report_review_digest` ON `cm_report_snapshots` (`pilot_id`,`id`,`content_digest`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_report_successor` ON `cm_report_snapshots` (`corrects_report_id`);--> statement-breakpoint
CREATE INDEX `cm_report_created` ON `cm_report_snapshots` (`pilot_id`,`created_at`,`id`);