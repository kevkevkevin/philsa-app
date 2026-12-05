ALTER TABLE `philsa_guest_clubs` ADD `chairman_id` text REFERENCES philsa_guest_profiles(id) ON DELETE SET NULL;
--> statement-breakpoint
CREATE INDEX `philsa_guest_profiles_club_idx` ON `philsa_guest_profiles` (`club_id`);
