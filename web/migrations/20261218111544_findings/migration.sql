CREATE TABLE `findings` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`title` text NOT NULL,
	`severity` text NOT NULL,
	`status` text DEFAULT 'open' NOT NULL,
	`claimed_by` text,
	`claimed_at` integer,
	`resolved_at` integer,
	`resolution_summary` text,
	`resolution_url` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT `fk_findings_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `findings_session_idx` ON `findings` (`session_id`);--> statement-breakpoint
CREATE INDEX `findings_status_updated_idx` ON `findings` (`status`,`updated_at`);