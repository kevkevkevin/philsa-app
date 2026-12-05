CREATE TABLE `play_court_matches` (
	`session_id` text NOT NULL,
	`court_index` integer NOT NULL,
	`id` text NOT NULL,
	`setup` text NOT NULL,
	`rallies` text DEFAULT '[]' NOT NULL,
	`version` integer DEFAULT 1 NOT NULL,
	`updated_at` text NOT NULL,
	`ended` integer DEFAULT false NOT NULL,
	PRIMARY KEY(`session_id`, `court_index`),
	FOREIGN KEY (`session_id`) REFERENCES `play_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
