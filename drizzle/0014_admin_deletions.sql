CREATE TABLE `__new_philsa_guest_clubs` (
	`id` text PRIMARY KEY NOT NULL,
	`created_by` text,
	`chairman_id` text,
	`name` text NOT NULL,
	`city` text NOT NULL,
	`lookup` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`website` text,
	`banner_key` text,
	`join_policy` text DEFAULT 'open' NOT NULL,
	`moderation_status` text DEFAULT 'approved' NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `philsa_guest_profiles`(`player_key`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`chairman_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
INSERT INTO `__new_philsa_guest_clubs`("id", "created_by", "chairman_id", "name", "city", "lookup", "description", "website", "banner_key", "join_policy", "moderation_status") SELECT "id", "created_by", "chairman_id", "name", "city", "lookup", "description", "website", "banner_key", "join_policy", "moderation_status" FROM `philsa_guest_clubs`;--> statement-breakpoint
DROP TABLE `philsa_guest_clubs`;--> statement-breakpoint
ALTER TABLE `__new_philsa_guest_clubs` RENAME TO `philsa_guest_clubs`;--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_guest_clubs_lookup_unique` ON `philsa_guest_clubs` (`lookup`);--> statement-breakpoint
ALTER TABLE `philsa_accounts` ADD `deleted_at` text;
--> statement-breakpoint
CREATE TRIGGER philsa_clear_deleted_club AFTER DELETE ON philsa_guest_clubs BEGIN
  UPDATE philsa_guest_profiles SET club_id = NULL WHERE club_id = OLD.id;
  UPDATE philsa_guest_profiles SET requested_club_id = NULL, club_request_status = NULL, club_requested_at = NULL WHERE requested_club_id = OLD.id;
END;
--> statement-breakpoint
CREATE TRIGGER philsa_clear_deleted_player AFTER UPDATE OF deleted_at ON philsa_accounts
WHEN OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL BEGIN
  UPDATE play_sessions SET ended_at = NEW.deleted_at WHERE owner = NEW.player_key AND ended_at IS NULL;
  UPDATE play_court_matches SET ended = 1, version = version + 1, updated_at = NEW.deleted_at, mutation_id = NULL
    WHERE ended = 0 AND completed = 0 AND (
      EXISTS (SELECT 1 FROM play_sessions s WHERE s.id = play_court_matches.session_id AND s.owner = NEW.player_key)
      OR EXISTS (SELECT 1 FROM json_each(coalesce(play_court_matches.participant_profiles, play_court_matches.ranked_profiles)) player
        JOIN philsa_guest_profiles p ON p.id = player.value WHERE p.player_key = NEW.player_key)
    );
  UPDATE philsa_points_battles SET status = 'cancelled' WHERE status IN ('offered', 'live') AND id IN (
    SELECT bp.battle_id FROM philsa_battle_players bp JOIN philsa_guest_profiles p ON p.id = bp.player_id WHERE p.player_key = NEW.player_key
  );
  DELETE FROM play_registrations WHERE player = NEW.player_key;
  DELETE FROM philsa_linked_profiles WHERE player_key = NEW.player_key;
  DELETE FROM philsa_match_preferences WHERE player_key = NEW.player_key;
  DELETE FROM philsa_account_sessions WHERE player_key = NEW.player_key;
  DELETE FROM philsa_guest_profiles WHERE player_key = NEW.player_key;
END;
--> statement-breakpoint
CREATE TRIGGER philsa_reject_deleted_profile BEFORE INSERT ON philsa_guest_profiles
WHEN EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = NEW.player_key AND deleted_at IS NOT NULL) BEGIN
  SELECT RAISE(ABORT, 'PHILSA account deleted');
END;
--> statement-breakpoint
CREATE TRIGGER philsa_reject_deleted_preferences BEFORE INSERT ON philsa_match_preferences
WHEN EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = NEW.player_key AND deleted_at IS NOT NULL) BEGIN
  SELECT RAISE(ABORT, 'PHILSA account deleted');
END;
--> statement-breakpoint
CREATE TRIGGER philsa_reject_deleted_registration BEFORE INSERT ON play_registrations
WHEN EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = NEW.player AND deleted_at IS NOT NULL) BEGIN
  SELECT RAISE(ABORT, 'PHILSA account deleted');
END;
