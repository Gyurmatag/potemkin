CREATE TABLE `acme_customers` (
	`id` text PRIMARY KEY,
	`name` text NOT NULL,
	`email` text NOT NULL,
	`country` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `acme_invoices` (
	`id` text PRIMARY KEY,
	`owner_id` text NOT NULL,
	`customer_id` text NOT NULL,
	`number` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`status` text NOT NULL,
	`issued_at` integer NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	CONSTRAINT `fk_acme_invoices_owner_id_acme_users_id_fk` FOREIGN KEY (`owner_id`) REFERENCES `acme_users`(`id`),
	CONSTRAINT `fk_acme_invoices_customer_id_acme_customers_id_fk` FOREIGN KEY (`customer_id`) REFERENCES `acme_customers`(`id`)
);
--> statement-breakpoint
CREATE TABLE `acme_users` (
	`id` text PRIMARY KEY,
	`email` text NOT NULL,
	`name` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `acme_invoices_owner_idx` ON `acme_invoices` (`owner_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `acme_invoices_number_idx` ON `acme_invoices` (`number`);--> statement-breakpoint
CREATE UNIQUE INDEX `acme_users_email_idx` ON `acme_users` (`email`);