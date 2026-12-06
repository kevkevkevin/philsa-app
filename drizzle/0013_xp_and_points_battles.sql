CREATE TABLE `philsa_battle_balance_baseline` (
	`player_id` text PRIMARY KEY NOT NULL,
	`balance` integer NOT NULL,
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `philsa_battle_players` (
	`battle_id` text NOT NULL,
	`player_id` text NOT NULL,
	`slot` integer NOT NULL,
	`accepted_at` text,
	PRIMARY KEY(`battle_id`, `player_id`),
	FOREIGN KEY (`battle_id`) REFERENCES `philsa_points_battles`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_battle_players_player_idx` ON `philsa_battle_players` (`player_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_battle_players_slot_idx` ON `philsa_battle_players` (`battle_id`,`slot`);--> statement-breakpoint
CREATE TABLE `philsa_completed_game_xp` (
	`session_id` text NOT NULL,
	`match_id` text NOT NULL,
	`player_id` text NOT NULL,
	PRIMARY KEY(`session_id`, `match_id`, `player_id`),
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_completed_game_xp_player_idx` ON `philsa_completed_game_xp` (`player_id`);--> statement-breakpoint
CREATE TABLE `philsa_open_play_rewards` (
	`session_id` text NOT NULL,
	`player_id` text NOT NULL,
	PRIMARY KEY(`session_id`, `player_id`),
	FOREIGN KEY (`player_id`) REFERENCES `philsa_guest_profiles`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `philsa_open_play_rewards_player_idx` ON `philsa_open_play_rewards` (`player_id`);--> statement-breakpoint
CREATE TABLE `philsa_points_battles` (
	`id` text PRIMARY KEY NOT NULL,
	`session_id` text NOT NULL,
	`created_by` text NOT NULL,
	`stake` integer NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`expires_at` text NOT NULL,
	`match_id` text,
	`winner` integer
);
--> statement-breakpoint
CREATE INDEX `philsa_points_battles_session_idx` ON `philsa_points_battles` (`session_id`,`status`);--> statement-breakpoint
CREATE UNIQUE INDEX `philsa_points_battles_match_idx` ON `philsa_points_battles` (`session_id`,`match_id`);--> statement-breakpoint
ALTER TABLE `play_court_matches` ADD `participant_profiles` text;
--> statement-breakpoint
INSERT INTO philsa_battle_balance_baseline (player_id, balance)
SELECT p.id, max(0, 200 + coalesce((SELECT sum(r.join_points) FROM play_registrations r WHERE r.player = p.player_key AND r.linked_profile_id IS NULL), 0)
  + 10 * coalesce((SELECT sum(CASE WHEN ranked.won THEN 1 ELSE -1 END) FROM philsa_ranked_results ranked WHERE ranked.player_id = p.id), 0))
FROM philsa_guest_profiles p;
--> statement-breakpoint
INSERT INTO philsa_completed_game_xp (session_id, match_id, player_id)
SELECT session_id, match_id, player_id FROM philsa_ranked_results;
--> statement-breakpoint
CREATE TRIGGER philsa_battle_close_session AFTER UPDATE OF ended_at ON play_sessions
WHEN NEW.ended_at IS NOT NULL AND OLD.ended_at IS NULL BEGIN
  UPDATE philsa_points_battles SET status = 'cancelled' WHERE session_id = NEW.id AND status IN ('offered', 'live');
END;
--> statement-breakpoint
CREATE TRIGGER philsa_battle_delete_session AFTER DELETE ON play_sessions BEGIN
  UPDATE philsa_points_battles SET status = 'cancelled' WHERE session_id = OLD.id AND status IN ('offered', 'live');
END;
--> statement-breakpoint
CREATE TRIGGER philsa_battle_release_leaver AFTER DELETE ON play_registrations BEGIN
  UPDATE philsa_points_battles SET status = 'cancelled' WHERE session_id = OLD.session_id AND status = 'offered'
    AND id IN (SELECT bp.battle_id FROM philsa_battle_players bp JOIN philsa_guest_profiles p ON p.id = bp.player_id WHERE p.player_key = OLD.player);
END;
--> statement-breakpoint
CREATE TRIGGER philsa_battle_release_banned AFTER UPDATE OF moderation_status ON philsa_accounts
WHEN NEW.moderation_status = 'banned' AND OLD.moderation_status <> 'banned' BEGIN
  UPDATE philsa_points_battles SET status = 'cancelled' WHERE status IN ('offered', 'live')
    AND id IN (SELECT bp.battle_id FROM philsa_battle_players bp JOIN philsa_guest_profiles p ON p.id = bp.player_id WHERE p.player_key = NEW.player_key);
END;
