ALTER TABLE `sites` ADD `owner_user_id` text;--> statement-breakpoint
CREATE INDEX `sites_owner_idx` ON `sites` (`owner_user_id`);