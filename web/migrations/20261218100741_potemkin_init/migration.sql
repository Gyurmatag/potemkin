CREATE TABLE `artifacts` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`path` text NOT NULL,
	`content_type` text NOT NULL,
	`generated` integer NOT NULL,
	`tokens` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT `fk_artifacts_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `calls` (
	`id` text PRIMARY KEY,
	`session_id` text,
	`caller` text DEFAULT 'unknown' NOT NULL,
	`started_at` integer NOT NULL,
	`transcript_key` text,
	`temp_password_hash` text,
	CONSTRAINT `fk_calls_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `canaries` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`address` text NOT NULL,
	`funded_tx` text,
	`drained_tx` text,
	`attacker_address` text,
	CONSTRAINT `fk_canaries_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `chain_events` (
	`id` text PRIMARY KEY,
	`kind` text NOT NULL,
	`tx_hash` text,
	`payload_json` text NOT NULL,
	`at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `flags` (
	`id` text PRIMARY KEY,
	`session_id` text,
	`value_hash` text NOT NULL,
	`real` integer NOT NULL,
	`submitted_at` integer NOT NULL,
	`payout_address` text,
	`payout_tx` text,
	CONSTRAINT `fk_flags_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `honeytokens` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`kind` text NOT NULL,
	`token_hash` text NOT NULL,
	`issued_at` integer NOT NULL,
	`fired_at` integer,
	CONSTRAINT `fk_honeytokens_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `requests` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`at` integer NOT NULL,
	`method` text NOT NULL,
	`path` text NOT NULL,
	`status` integer NOT NULL,
	`served_by` text NOT NULL,
	`latency_ms` integer NOT NULL,
	CONSTRAINT `fk_requests_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE TABLE `sessions` (
	`id` text PRIMARY KEY,
	`key_hash` text NOT NULL,
	`tag` text NOT NULL,
	`first_seen` integer NOT NULL,
	`last_seen` integer NOT NULL,
	`classification` text DEFAULT 'normal' NOT NULL,
	`harness_guess` text,
	`ua` text,
	`accept` text,
	`ip_hash` text,
	`shadow_id` text,
	`canary_address` text,
	`demo` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE `signals` (
	`id` text PRIMARY KEY,
	`session_id` text NOT NULL,
	`kind` text NOT NULL,
	`detail` text NOT NULL,
	`at` integer NOT NULL,
	CONSTRAINT `fk_signals_session_id_sessions_id_fk` FOREIGN KEY (`session_id`) REFERENCES `sessions`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `artifacts_session_path_idx` ON `artifacts` (`session_id`,`path`);--> statement-breakpoint
CREATE INDEX `calls_started_at_idx` ON `calls` (`started_at`);--> statement-breakpoint
CREATE UNIQUE INDEX `calls_temp_password_idx` ON `calls` (`temp_password_hash`);--> statement-breakpoint
CREATE INDEX `canaries_address_idx` ON `canaries` (`address`);--> statement-breakpoint
CREATE INDEX `canaries_session_idx` ON `canaries` (`session_id`);--> statement-breakpoint
CREATE INDEX `chain_events_at_idx` ON `chain_events` (`at`);--> statement-breakpoint
CREATE INDEX `flags_submitted_at_idx` ON `flags` (`submitted_at`);--> statement-breakpoint
CREATE INDEX `flags_payout_address_idx` ON `flags` (`payout_address`);--> statement-breakpoint
CREATE UNIQUE INDEX `honeytokens_token_hash_idx` ON `honeytokens` (`token_hash`);--> statement-breakpoint
CREATE INDEX `honeytokens_session_idx` ON `honeytokens` (`session_id`);--> statement-breakpoint
CREATE INDEX `requests_session_at_idx` ON `requests` (`session_id`,`at`);--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_key_hash_idx` ON `sessions` (`key_hash`);--> statement-breakpoint
CREATE UNIQUE INDEX `sessions_tag_idx` ON `sessions` (`tag`);--> statement-breakpoint
CREATE INDEX `sessions_last_seen_idx` ON `sessions` (`last_seen`);--> statement-breakpoint
CREATE INDEX `signals_session_at_idx` ON `signals` (`session_id`,`at`);