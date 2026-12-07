import { foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

export const tournaments = sqliteTable("philsa_tournaments", {
  id: text().primaryKey().notNull(),
  title: text().notNull(),
  venue: text().notNull(),
  format: text({ enum: ["round-robin", "single-elimination"] }).notNull(),
  status: text({ enum: ["draft", "live", "completed", "cancelled"] }).notNull(),
  details: text().notNull(),
  createdAt: text("created_at").notNull(),
  startedAt: text("started_at"),
  endedAt: text("ended_at"),
  version: integer().notNull().default(0),
}, (table) => [uniqueIndex("philsa_tournaments_one_live").on(table.status).where(sql`${table.status} = 'live'`)]);

export const sessions = sqliteTable("play_sessions", {
  id: text().primaryKey().notNull(),
  owner: text().notNull(),
  title: text().notNull(),
  venue: text().notNull(),
  court: text().notNull(),
  courtsJson: text("courts_json").notNull().default("[]"),
  mapUrl: text("map_url").notNull(),
  startsAt: text("starts_at").notNull(),
  endedAt: text("ended_at"),
  priceHalalas: integer("price_halalas"),
  duration: integer().notNull(),
  capacity: integer().notNull(),
  level: text().notNull(),
  notes: text().notNull(),
  host: text().notNull(),
}, (table) => [index("play_sessions_starts_at").on(table.startsAt)]);

export const registrations = sqliteTable("play_registrations", {
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  player: text().notNull(),
  name: text().notNull(),
  joinedAt: text("joined_at").notNull(),
  checkedInAt: text("checked_in_at"),
  joinPoints: integer("join_points").notNull().default(0),
  linkedProfileId: text("linked_profile_id"),
}, (table) => [
  primaryKey({ columns: [table.sessionId, table.player] }),
  index("play_registrations_player_idx").on(table.player),
  index("play_registrations_linked_profile_idx").on(table.linkedProfileId),
  uniqueIndex("play_registrations_session_linked_idx").on(table.sessionId, table.linkedProfileId),
]);

export const sessionScorers = sqliteTable("play_session_scorers", {
  sessionId: text("session_id").primaryKey().notNull(),
  player: text().notNull(),
}, (table) => [
  foreignKey({ columns: [table.sessionId, table.player], foreignColumns: [registrations.sessionId, registrations.player] }).onDelete("cascade"),
  index("play_session_scorers_player_idx").on(table.player),
]);

export const linkedProfiles = sqliteTable("philsa_linked_profiles", {
  id: text().primaryKey().notNull(),
  playerKey: text("player_key").notNull(),
  displayName: text("display_name").notNull(),
  avatar: text().notNull(),
  skillLevel: integer("skill_level").notNull(),
  updatedAt: text("updated_at").notNull(),
}, (table) => [index("philsa_linked_profiles_player_idx").on(table.playerKey, table.updatedAt)]);

export const courtMatches = sqliteTable("play_court_matches", {
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  courtIndex: integer("court_index").notNull(),
  id: text().notNull(),
  setup: text().notNull(),
  rallies: text().notNull().default("[]"),
  version: integer().notNull().default(1),
  updatedAt: text("updated_at").notNull(),
  ended: integer({ mode: "boolean" }).notNull().default(false),
  completed: integer({ mode: "boolean" }).notNull().default(false),
  rosterIds: text("roster_ids"),
  mutationId: text("mutation_id"),
  rankedProfiles: text("ranked_profiles"),
  playerAvatars: text("player_avatars"),
  participantProfiles: text("participant_profiles"),
}, (table) => [primaryKey({ columns: [table.sessionId, table.courtIndex] })]);

export const sessionGames = sqliteTable("play_session_games", {
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  id: text().notNull(),
  courtIndex: integer("court_index").notNull(),
  rosterIds: text("roster_ids"),
  players: text().notNull(),
  scoreA: integer("score_a").notNull(),
  scoreB: integer("score_b").notNull(),
  completedAt: text("completed_at").notNull(),
}, (table) => [primaryKey({ columns: [table.sessionId, table.id] })]);

export const guestProfiles = sqliteTable("philsa_guest_profiles", {
  playerKey: text("player_key").primaryKey().notNull(),
  id: text().notNull().unique(),
  displayName: text("display_name").notNull(),
  username: text().notNull().unique(),
  avatar: text().notNull(),
  city: text().notNull(),
  skillLevel: integer("skill_level").notNull(),
  clubId: text("club_id"),
  requestedClubId: text("requested_club_id"),
  clubRequestStatus: text("club_request_status", { enum: ["pending", "declined"] }),
  clubRequestedAt: text("club_requested_at"),
  matchCategory: text("match_category"),
  namesLockedUntil: text("names_locked_until"),
}, (table) => [index("philsa_guest_profiles_club_idx").on(table.clubId),
  index("philsa_guest_profiles_club_requests_idx").on(table.requestedClubId, table.clubRequestStatus, table.clubRequestedAt)]);

export const playerPhotos = sqliteTable("philsa_player_photos", {
  playerId: text("player_id").primaryKey().notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
  revision: text().notNull(),
  jpeg: text().notNull(),
});

export const accounts = sqliteTable("philsa_accounts", {
  authSubject: text("auth_subject").primaryKey().notNull(),
  playerKey: text("player_key").notNull().unique(),
  createdAt: text("created_at").notNull(),
  email: text(),
  moderationStatus: text("moderation_status", { enum: ["approved", "banned"] }).notNull().default("approved"),
  deletedAt: text("deleted_at"),
});

export const accountSessions = sqliteTable("philsa_account_sessions", {
  tokenHash: text("token_hash").primaryKey().notNull(),
  playerKey: text("player_key").notNull().references(() => accounts.playerKey, { onDelete: "cascade" }),
  expiresAt: text("expires_at").notNull(),
}, (table) => [index("philsa_account_sessions_expiry_idx").on(table.expiresAt)]);

export const playerMatchPreferences = sqliteTable("philsa_match_preferences", {
  playerKey: text("player_key").primaryKey().notNull(),
  skillLevel: integer("skill_level").notNull(),
  matchCategory: text("match_category"),
});

export const guestClubs = sqliteTable("philsa_guest_clubs", {
  id: text().primaryKey().notNull(),
  createdBy: text("created_by").references(() => guestProfiles.playerKey, { onDelete: "set null" }),
  chairmanId: text("chairman_id").references(() => guestProfiles.id, { onDelete: "set null" }),
  name: text().notNull(),
  city: text().notNull(),
  lookup: text().notNull().unique(),
  description: text().notNull().default(""),
  website: text(),
  bannerKey: text("banner_key"),
  joinPolicy: text("join_policy", { enum: ["open", "approval"] }).notNull().default("open"),
  moderationStatus: text("moderation_status", { enum: ["pending", "approved", "rejected"] }).notNull().default("approved"),
});

export const courtDirectory = sqliteTable("philsa_court_directory", {
  id: text().primaryKey().notNull(),
  details: text().notNull(),
  archivedAt: text("archived_at"),
});

export const guestMatchHistory = sqliteTable("philsa_guest_match_history", {
  playerKey: text("player_key").notNull().references(() => guestProfiles.playerKey, { onDelete: "cascade" }),
  id: text().notNull(),
  result: text().notNull(),
  playedAt: text("played_at").notNull(),
}, (table) => [
  primaryKey({ columns: [table.playerKey, table.id] }),
  index("philsa_guest_match_date_idx").on(table.playerKey, table.playedAt),
]);

export const rankedResults = sqliteTable("philsa_ranked_results", {
  sessionId: text("session_id").notNull(),
  matchId: text("match_id").notNull(),
  playerId: text("player_id").notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
  won: integer({ mode: "boolean" }).notNull(),
}, (table) => [
  primaryKey({ columns: [table.sessionId, table.matchId, table.playerId] }),
  index("philsa_ranked_results_player_idx").on(table.playerId),
]);

export const pointsBattles = sqliteTable("philsa_points_battles", {
  id: text().primaryKey().notNull(),
  sessionId: text("session_id").notNull(),
  createdBy: text("created_by").notNull(),
  stake: integer().notNull(),
  status: text({ enum: ["offered", "live", "settled", "cancelled", "declined"] }).notNull(),
  createdAt: text("created_at").notNull(),
  expiresAt: text("expires_at").notNull(),
  matchId: text("match_id"),
  winner: integer(),
}, (table) => [index("philsa_points_battles_session_idx").on(table.sessionId, table.status),
  uniqueIndex("philsa_points_battles_match_idx").on(table.sessionId, table.matchId)]);

export const battlePlayers = sqliteTable("philsa_battle_players", {
  battleId: text("battle_id").notNull().references(() => pointsBattles.id, { onDelete: "cascade" }),
  playerId: text("player_id").notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
  slot: integer().notNull(),
  acceptedAt: text("accepted_at"),
}, (table) => [primaryKey({ columns: [table.battleId, table.playerId] }), index("philsa_battle_players_player_idx").on(table.playerId),
  uniqueIndex("philsa_battle_players_slot_idx").on(table.battleId, table.slot)]);

export const battleBalanceBaseline = sqliteTable("philsa_battle_balance_baseline", {
  playerId: text("player_id").primaryKey().notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
  balance: integer().notNull(),
});

export const openPlayRewards = sqliteTable("philsa_open_play_rewards", {
  sessionId: text("session_id").notNull(),
  playerId: text("player_id").notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
}, (table) => [primaryKey({ columns: [table.sessionId, table.playerId] }), index("philsa_open_play_rewards_player_idx").on(table.playerId)]);

export const completedGameXp = sqliteTable("philsa_completed_game_xp", {
  sessionId: text("session_id").notNull(),
  matchId: text("match_id").notNull(),
  playerId: text("player_id").notNull().references(() => guestProfiles.id, { onDelete: "cascade" }),
  completedAt: text("completed_at"),
}, (table) => [primaryKey({ columns: [table.sessionId, table.matchId, table.playerId] }), index("philsa_completed_game_xp_player_idx").on(table.playerId)]);
