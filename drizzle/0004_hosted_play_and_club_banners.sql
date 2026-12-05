CREATE TABLE `philsa_match_preferences` (
	`player_key` text PRIMARY KEY NOT NULL,
	`skill_level` integer NOT NULL,
	`match_category` text
);
--> statement-breakpoint
CREATE TABLE `play_session_games` (
	`session_id` text NOT NULL,
	`id` text NOT NULL,
	`court_index` integer NOT NULL,
	`roster_ids` text,
	`players` text NOT NULL,
	`score_a` integer NOT NULL,
	`score_b` integer NOT NULL,
	`completed_at` text NOT NULL,
	PRIMARY KEY(`session_id`, `id`),
	FOREIGN KEY (`session_id`) REFERENCES `play_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `completed` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `roster_ids` text;--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `mutation_id` text;--> statement-breakpoint
ALTER TABLE `philsa_guest_clubs` ADD `banner_key` text;--> statement-breakpoint
ALTER TABLE `philsa_guest_profiles` ADD `match_category` text;--> statement-breakpoint
ALTER TABLE `play_registrations` ADD `checked_in_at` text;