CREATE TABLE `play_session_scorers` (
	`session_id` text PRIMARY KEY NOT NULL,
	`player` text NOT NULL,
	FOREIGN KEY (`session_id`,`player`) REFERENCES `play_registrations`(`session_id`,`player`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `play_session_scorers_player_idx` ON `play_session_scorers` (`player`);