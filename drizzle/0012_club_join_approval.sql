ALTER TABLE `philsa_guest_clubs` ADD `join_policy` text DEFAULT 'open' NOT NULL;--> statement-breakpoint
ALTER TABLE `philsa_guest_profiles` ADD `requested_club_id` text;--> statement-breakpoint
ALTER TABLE `philsa_guest_profiles` ADD `club_request_status` text;--> statement-breakpoint
ALTER TABLE `philsa_guest_profiles` ADD `club_requested_at` text;--> statement-breakpoint
CREATE INDEX `philsa_guest_profiles_club_requests_idx` ON `philsa_guest_profiles` (`requested_club_id`,`club_request_status`,`club_requested_at`);
--> statement-breakpoint
UPDATE `philsa_accounts` SET `moderation_status` = 'approved' WHERE `moderation_status` = 'pending';
