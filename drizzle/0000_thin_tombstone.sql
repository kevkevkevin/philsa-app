CREATE TABLE `play_registrations` (
	`session_id` text NOT NULL,
	`player` text NOT NULL,
	`name` text NOT NULL,
	`joined_at` text NOT NULL,
	PRIMARY KEY(`session_id`, `player`),
	FOREIGN KEY (`session_id`) REFERENCES `play_sessions`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `play_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`title` text NOT NULL,
	`venue` text NOT NULL,
	`court` text NOT NULL,
	`map_url` text NOT NULL,
	`starts_at` text NOT NULL,
	`duration` integer NOT NULL,
	`capacity` integer NOT NULL,
	`level` text NOT NULL,
	`notes` text NOT NULL,
	`host` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `play_sessions_starts_at` ON `play_sessions` (`starts_at`);