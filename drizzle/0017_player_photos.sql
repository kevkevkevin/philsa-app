CREATE TABLE `philsa_player_photos` (
	`player_id` text PRIMARY KEY NOT NULL,
	`revision` text NOT NULL,
	`jpeg` text NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
