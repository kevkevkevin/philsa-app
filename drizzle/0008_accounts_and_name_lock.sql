CREATE TABLE `philsa_account_sessions` (
	`token_hash` text PRIMARY KEY NOT NULL,
	`player_key` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`player_key`) REFERENCES `philsa_accounts`(`player_key`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_account_sessions_expiry_idx` ON `philsa_account_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `philsa_accounts` (
	`auth_subject` text PRIMARY KEY NOT NULL,
	`player_key` text NOT NULL,
	`created_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_accounts_player_key_unique` ON `philsa_accounts` (`player_key`);--> statement-breakpoint
ALTER TABLE `philsa_guest_profiles` ADD `names_locked_until` text;
--> statement-breakpoint
UPDATE `philsa_guest_profiles` SET `names_locked_until` = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+30 days')
WHERE `names_locked_until` IS NULL;
