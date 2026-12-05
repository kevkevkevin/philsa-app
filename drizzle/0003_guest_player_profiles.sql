CREATE TABLE `philsa_guest_clubs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_by` text NOT NULL,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`lookup` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`website` text,
	FOREIGN KEY (`created_by`) REFERENCES `philsa_guest_profiles`(`player_key`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_guest_clubs_lookup_unique` ON `philsa_guest_clubs` (`lookup`);--> statement-breakpoint
CREATE TABLE `philsa_guest_match_history` (
	`player_key` text NOT NULL,
	`id` text NOT NULL,
	`result` text NOT NULL,
	`played_at` text NOT NULL,
	PRIMARY KEY(`player_key`, `id`),
	FOREIGN KEY (`player_key`) REFERENCES `philsa_guest_profiles`(`player_key`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_guest_match_date_idx` ON `philsa_guest_match_history` (`player_key`,`played_at`);--> statement-breakpoint
CREATE TABLE `philsa_guest_profiles` (
	`player_key` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`display_name` text NOT NULL,
	`username` text NOT NULL,
	`avatar` text NOT NULL,
	`city` text NOT NULL,
	`skill_level` integer NOT NULL,
	`club_id` text
);
--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_guest_profiles_id_unique` ON `philsa_guest_profiles` (`id`);--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_guest_profiles_username_unique` ON `philsa_guest_profiles` (`username`);