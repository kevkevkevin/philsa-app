CREATE TABLE `philsa_ranked_results` (
	`session_id` text NOT NULL,
	`match_id` text NOT NULL,
	`player_id` text NOT NULL,
	`won` integer NOT NULL,
	PRIMARY KEY(`session_id`, `match_id`, `player_id`),
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_ranked_results_player_idx` ON `philsa_ranked_results` (`player_id`);--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `ranked_profiles` text;--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `player_avatars` text;