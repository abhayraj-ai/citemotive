CREATE TABLE `cm_activity_events` (
	`id` text PRIMARY KEY NOT NULL,
	`operator_id` text,
	`action` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text NOT NULL,
	`pilot_id` text,
	`occurred_at` integer NOT NULL,
	`request_id` text NOT NULL,
	`metadata_json` text NOT NULL,
	FOREIGN KEY (`operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_activity_metadata" CHECK(json_valid("cm_activity_events"."metadata_json")),
	CONSTRAINT "cm_mutation_guard" CHECK("cm_activity_events"."action" != 'mutation_assertion' OR coalesce(json_type("cm_activity_events"."metadata_json", '$.guardPassed') = 'integer' AND json_extract("cm_activity_events"."metadata_json", '$.guardPassed') = 1, 0))
);
--> statement-breakpoint
CREATE INDEX `cm_activity_resource` ON `cm_activity_events` (`resource_type`,`resource_id`,`occurred_at`);--> statement-breakpoint
CREATE INDEX `cm_activity_pilot` ON `cm_activity_events` (`pilot_id`,`occurred_at`,`id`);--> statement-breakpoint
CREATE TABLE `audits` (
	`id` text PRIMARY KEY NOT NULL,
	`domain` text NOT NULL,
	`report` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `audits_domain_created_idx` ON `audits` (`domain`,`created_at`);--> statement-breakpoint
CREATE TABLE `cm_consent_versions` (
	`id` text PRIMARY KEY NOT NULL,
	`purpose` text NOT NULL,
	`text` text NOT NULL,
	`text_digest` text NOT NULL,
	`published_at` integer NOT NULL,
	`retired_at` integer,
	CONSTRAINT "cm_consent_purpose" CHECK("cm_consent_versions"."purpose" = 'inquiry_handling')
);
--> statement-breakpoint
CREATE TABLE `cm_inquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`receipt_id` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`website_origin` text NOT NULL,
	`challenge` text NOT NULL,
	`audit_id` text,
	`consent_version_id` text NOT NULL,
	`consent_accepted_at` integer NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`last_meaningful_activity_at` integer NOT NULL,
	FOREIGN KEY (`audit_id`) REFERENCES `cm_public_audits`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`consent_version_id`) REFERENCES `cm_consent_versions`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_inquiry_status" CHECK("cm_inquiries"."status" IN ('new','qualified','not_fit','converted')),
	CONSTRAINT "cm_inquiry_version" CHECK("cm_inquiries"."version" >= 1),
	CONSTRAINT "cm_inquiry_text_bounds" CHECK(length("cm_inquiries"."name") BETWEEN 1 AND 120 AND length("cm_inquiries"."email") BETWEEN 3 AND 254 AND length("cm_inquiries"."challenge") BETWEEN 1 AND 2000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_inquiry_receipt` ON `cm_inquiries` (`receipt_id`);--> statement-breakpoint
CREATE INDEX `cm_inquiry_created` ON `cm_inquiries` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_inquiry_status_created` ON `cm_inquiries` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_inquiry_retention` ON `cm_inquiries` (`last_meaningful_activity_at`);--> statement-breakpoint
CREATE INDEX `cm_inquiry_audit` ON `cm_inquiries` (`audit_id`);--> statement-breakpoint
CREATE TABLE `cm_idempotency_records` (
	`id` text PRIMARY KEY NOT NULL,
	`scope` text NOT NULL,
	`key_digest` text NOT NULL,
	`request_fingerprint` text NOT NULL,
	`state` text NOT NULL,
	`lease_generation` integer NOT NULL,
	`lease_until` integer NOT NULL,
	`resource_type` text,
	`resource_id` text,
	`response_status` integer,
	`response_json` text,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "cm_idem_state" CHECK("cm_idempotency_records"."state" IN ('reserved','completed','retryable')),
	CONSTRAINT "cm_idem_generation" CHECK("cm_idempotency_records"."lease_generation" >= 1),
	CONSTRAINT "cm_idem_completed" CHECK("cm_idempotency_records"."state" != 'completed' OR ("cm_idempotency_records"."response_status" IS NOT NULL AND "cm_idempotency_records"."response_json" IS NOT NULL AND json_valid("cm_idempotency_records"."response_json"))),
	CONSTRAINT "cm_idem_retention" CHECK("cm_idempotency_records"."expires_at" = "cm_idempotency_records"."created_at" + 86400000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_idem_scope_key` ON `cm_idempotency_records` (`scope`,`key_digest`);--> statement-breakpoint
CREATE INDEX `cm_idem_expiry` ON `cm_idempotency_records` (`expires_at`);--> statement-breakpoint
CREATE TABLE `inquiries` (
	`id` text PRIMARY KEY NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`website` text NOT NULL,
	`message` text NOT NULL,
	`report_id` text,
	`consent_version` text NOT NULL,
	`status` text DEFAULT 'new' NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `inquiries_status_created_idx` ON `inquiries` (`status`,`created_at`);--> statement-breakpoint
CREATE TABLE `cm_operators` (
	`id` text PRIMARY KEY NOT NULL,
	`identity_issuer` text NOT NULL,
	`identity_subject` text NOT NULL,
	`display_name` text NOT NULL,
	`active` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "cm_operator_active" CHECK("cm_operators"."active" IN (0,1)),
	CONSTRAINT "cm_operator_version" CHECK("cm_operators"."version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_operator_identity` ON `cm_operators` (`identity_issuer`,`identity_subject`);--> statement-breakpoint
CREATE TABLE `cm_public_audits` (
	`id` text PRIMARY KEY NOT NULL,
	`website_origin` text NOT NULL,
	`status` text NOT NULL,
	`checked_at` integer NOT NULL,
	`check_version` text NOT NULL,
	`findings_json` text NOT NULL,
	`limitations_json` text NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "cm_audit_status" CHECK("cm_public_audits"."status" IN ('complete','partial')),
	CONSTRAINT "cm_audit_json" CHECK(json_valid("cm_public_audits"."findings_json") AND json_valid("cm_public_audits"."limitations_json")),
	CONSTRAINT "cm_audit_retention" CHECK("cm_public_audits"."expires_at" = "cm_public_audits"."checked_at" + 7776000000)
);
--> statement-breakpoint
CREATE INDEX `cm_audit_expiry` ON `cm_public_audits` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cm_rate_limit_buckets` (
	`rule` text NOT NULL,
	`subject_digest` text NOT NULL,
	`window_start` integer NOT NULL,
	`window_end` integer NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`rule`, `subject_digest`, `window_start`),
	CONSTRAINT "cm_rate_count" CHECK("cm_rate_limit_buckets"."count" >= 0),
	CONSTRAINT "cm_rate_window" CHECK("cm_rate_limit_buckets"."window_end" > "cm_rate_limit_buckets"."window_start" AND "cm_rate_limit_buckets"."expires_at" >= "cm_rate_limit_buckets"."window_end" AND "cm_rate_limit_buckets"."expires_at" <= "cm_rate_limit_buckets"."window_end" + 86400000)
);
--> statement-breakpoint
CREATE INDEX `cm_rate_expiry` ON `cm_rate_limit_buckets` (`expires_at`);--> statement-breakpoint
CREATE TABLE `usage` (
	`key` text PRIMARY KEY NOT NULL,
	`count` integer NOT NULL,
	`expires_at` integer NOT NULL
);
