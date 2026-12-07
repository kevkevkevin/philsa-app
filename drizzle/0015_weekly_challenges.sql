ALTER TABLE `philsa_completed_game_xp` ADD `completed_at` text;
--> statement-breakpoint
UPDATE philsa_completed_game_xp AS xp SET completed_at = (
  SELECT game.completed_at FROM play_session_games game WHERE game.session_id = xp.session_id AND game.id = xp.match_id
);
