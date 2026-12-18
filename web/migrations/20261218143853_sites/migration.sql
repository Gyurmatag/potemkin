CREATE TABLE `sites` (
	`id` text PRIMARY KEY,
	`origin` text,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE `sessions` ADD `site` text;--> statement-breakpoint
CREATE INDEX `sessions_site_idx` ON `sessions` (`site`);