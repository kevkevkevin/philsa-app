CREATE TABLE `philsa_tournaments` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`venue` text NOT NULL,
	`format` text NOT NULL,
	`status` text NOT NULL,
	`details` text NOT NULL,
	`created_at` text NOT NULL,
	`started_at` text,
	`ended_at` text,
	`version` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_tournaments_one_live` ON `philsa_tournaments` (`status`) WHERE "philsa_tournaments"."status" = 'live';