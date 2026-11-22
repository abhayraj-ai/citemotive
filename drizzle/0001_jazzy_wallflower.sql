CREATE TABLE `cm_inquiry_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`inquiry_id` text NOT NULL,
	`note` text NOT NULL,
	`supersedes_note_id` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`inquiry_id`) REFERENCES `cm_inquiries`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`inquiry_id`,`supersedes_note_id`) REFERENCES `cm_inquiry_notes`(`inquiry_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_note_length" CHECK(length("cm_inquiry_notes"."note") BETWEEN 1 AND 4000),
	CONSTRAINT "cm_note_not_self" CHECK("cm_inquiry_notes"."supersedes_note_id" IS NULL OR "cm_inquiry_notes"."supersedes_note_id" != "cm_inquiry_notes"."id")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_note_parent_id` ON `cm_inquiry_notes` (`inquiry_id`,`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_note_successor` ON `cm_inquiry_notes` (`supersedes_note_id`);--> statement-breakpoint
CREATE INDEX `cm_note_inquiry_time` ON `cm_inquiry_notes` (`inquiry_id`,`created_at`,`id`);--> statement-breakpoint
CREATE TABLE `cm_pilot_agreements` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`revision` integer NOT NULL,
	`scope_reference` text NOT NULL,
	`access_arrangement_reference` text NOT NULL,
	`payment_arrangement_reference` text NOT NULL,
	`agreed_start_date` text NOT NULL,
	`confirmed_by` text NOT NULL,
	`confirmed_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`pilot_id`) REFERENCES `cm_pilots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_agreement_revision" CHECK("cm_pilot_agreements"."revision" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_agreement_pilot_revision` ON `cm_pilot_agreements` (`pilot_id`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_agreement_pilot_id` ON `cm_pilot_agreements` (`pilot_id`,`id`);--> statement-breakpoint
CREATE TABLE `cm_pilots` (
	`id` text PRIMARY KEY NOT NULL,
	`inquiry_id` text NOT NULL,
	`customer_name` text NOT NULL,
	`website_origin` text NOT NULL,
	`scope_summary` text NOT NULL,
	`status` text DEFAULT 'draft' NOT NULL,
	`active_agreement_id` text,
	`current_question_set_id` text,
	`question_set_version` integer DEFAULT 0 NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`closed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`inquiry_id`) REFERENCES `cm_inquiries`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`id`,`active_agreement_id`) REFERENCES `cm_pilot_agreements`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`id`,`current_question_set_id`) REFERENCES `cm_question_set_revisions`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_pilot_status" CHECK("cm_pilots"."status" IN ('draft','active','completed','cancelled')),
	CONSTRAINT "cm_pilot_version" CHECK("cm_pilots"."version" >= 1 AND "cm_pilots"."question_set_version" >= 0),
	CONSTRAINT "cm_pilot_closure" CHECK(("cm_pilots"."status" IN ('completed','cancelled') AND "cm_pilots"."closed_at" IS NOT NULL) OR ("cm_pilots"."status" IN ('draft','active') AND "cm_pilots"."closed_at" IS NULL)),
	CONSTRAINT "cm_pilot_active_pointers" CHECK("cm_pilots"."status" != 'active' OR ("cm_pilots"."active_agreement_id" IS NOT NULL AND "cm_pilots"."current_question_set_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE INDEX `cm_pilot_created` ON `cm_pilots` (`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_pilot_status_created` ON `cm_pilots` (`status`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_pilot_inquiry` ON `cm_pilots` (`inquiry_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `cm_pilot_closed` ON `cm_pilots` (`closed_at`);--> statement-breakpoint
CREATE TABLE `cm_question_items` (
	`pilot_id` text NOT NULL,
	`question_set_id` text NOT NULL,
	`question_id` text NOT NULL,
	`position` integer NOT NULL,
	`text` text NOT NULL,
	`intent` text NOT NULL,
	`language` text NOT NULL,
	`market` text NOT NULL,
	`research_notes` text NOT NULL,
	PRIMARY KEY(`pilot_id`, `question_set_id`, `question_id`),
	FOREIGN KEY (`pilot_id`,`question_set_id`) REFERENCES `cm_question_set_revisions`(`pilot_id`,`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_question_position_range" CHECK("cm_question_items"."position" BETWEEN 1 AND 25),
	CONSTRAINT "cm_question_text" CHECK(length("cm_question_items"."text") BETWEEN 1 AND 1000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_question_position` ON `cm_question_items` (`question_set_id`,`position`);--> statement-breakpoint
CREATE TABLE `cm_question_set_revisions` (
	`id` text PRIMARY KEY NOT NULL,
	`pilot_id` text NOT NULL,
	`revision` integer NOT NULL,
	`agreement_status` text NOT NULL,
	`agreed_by` text,
	`agreed_at` integer,
	`agreement_reference` text,
	`created_at` integer NOT NULL,
	`created_by_operator_id` text NOT NULL,
	FOREIGN KEY (`pilot_id`) REFERENCES `cm_pilots`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`created_by_operator_id`) REFERENCES `cm_operators`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "cm_question_set_revision_positive" CHECK("cm_question_set_revisions"."revision" >= 1),
	CONSTRAINT "cm_question_set_agreement" CHECK(("cm_question_set_revisions"."agreement_status" = 'draft' AND "cm_question_set_revisions"."agreed_by" IS NULL AND "cm_question_set_revisions"."agreed_at" IS NULL AND "cm_question_set_revisions"."agreement_reference" IS NULL) OR ("cm_question_set_revisions"."agreement_status" = 'agreed' AND "cm_question_set_revisions"."agreed_by" IS NOT NULL AND length("cm_question_set_revisions"."agreed_by") > 0 AND "cm_question_set_revisions"."agreed_at" IS NOT NULL AND "cm_question_set_revisions"."agreement_reference" IS NOT NULL AND length("cm_question_set_revisions"."agreement_reference") > 0))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cm_question_set_revision` ON `cm_question_set_revisions` (`pilot_id`,`revision`);--> statement-breakpoint
CREATE UNIQUE INDEX `cm_question_set_parent_id` ON `cm_question_set_revisions` (`pilot_id`,`id`);