CREATE TABLE `philsa_linked_profiles` (
	`id` text PRIMARY KEY NOT NULL,
	`player_key` text NOT NULL,
	`display_name` text NOT NULL,
	`avatar` text NOT NULL,
	`skill_level` integer NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `philsa_linked_profiles_player_idx` ON `philsa_linked_profiles` (`player_key`,`updated_at`);--> statement-breakpoint
ALTER TABLE `play_registrations` ADD `join_points` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `play_registrations` ADD `linked_profile_id` text;--> statement-breakpoint
CREATE INDEX `play_registrations_player_idx` ON `play_registrations` (`player`);--> statement-breakpoint
CREATE INDEX `play_registrations_linked_profile_idx` ON `play_registrations` (`linked_profile_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `play_registrations_session_linked_idx` ON `play_registrations` (`session_id`,`linked_profile_id`);--> statement-breakpoint
ALTER TABLE `play_sessions` ADD `price_halalas` integer;