import type { Database } from "@/db/runtime-types";
import type { HostedPlay, RosterPlayer } from "./hosted-play";
import { matchCategory, skillLevels, type PlayerAvatar } from "./players";
import type { LiveMatch } from "./live-matches";
import { scoreGame, type DoublesSetup, type ScoreEvent } from "./side-out";
import type { BattleCourt } from "./points-battles";
import { playerPhotoColumn } from "./player-photo";

export type HostedRow = {
  id: string; title: string; venue: string; starts_at: string; ended_at: string | null; court: string; courts_json: string; capacity: number; player_count: number;
  scorer: string | null;
};
export type MatchRow = {
  id: string; session_id: string; court_index: number; setup: string; rallies: string; version: number;
  updated_at: string; ended: number; completed: number; roster_ids: string | null; mutation_id: string | null;
  ranked_profiles: string | null; player_avatars: string | null;
  participant_profiles: string | null;
  player_photo_urls?: string | null;
  battle_id?: string | null; battle_stake?: number; battle_status?: BattleCourt["status"]; battle_winner?: BattleCourt["winner"];
};
export const courtMatchesQuery = `SELECT m.*, b.id AS battle_id, b.stake AS battle_stake, b.status AS battle_status, b.winner AS battle_winner,
  (SELECT json_group_array(seat.photoUrl) FROM (
    SELECT ${playerPhotoColumn("p.id")} AS photoUrl FROM json_each(coalesce(m.participant_profiles, m.ranked_profiles)) slot
    LEFT JOIN philsa_guest_profiles p ON p.id = slot.value
      AND NOT EXISTS (SELECT 1 FROM philsa_accounts a WHERE a.player_key = p.player_key AND a.moderation_status = 'banned')
    ORDER BY slot.key
  ) seat) AS player_photo_urls
  FROM play_court_matches m LEFT JOIN philsa_points_battles b ON b.session_id = m.session_id AND b.match_id = m.id`;
type RegisteredRow = { player: string; name: string; checked_in_at: string | null; skill_level: number | null; match_category: string | null;
  profile_id: string | null; avatar: PlayerAvatar | null; photoUrl: string | null; eligible: number };
export type RegisteredPlayer = RosterPlayer & { key: string; profileId: string | null };

export async function rosterId(sessionId: string, key: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${sessionId}:${key}`));
  return Array.from(new Uint8Array(hash).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function courtNames(row: Pick<HostedRow, "court" | "courts_json">): string[] {
  const courts = JSON.parse(row.courts_json) as string[];
  return courts.length ? courts : [row.court];
}

export function hostedPlay(row: HostedRow): HostedPlay {
  return { id: row.id, title: row.title, venue: row.venue, startsAt: row.starts_at, endedAt: row.ended_at,
    courts: courtNames(row), capacity: row.capacity, playerCount: row.player_count };
}

export function displayMatch(row: MatchRow, photoUrls?: LiveMatch["photoUrls"]): LiveMatch {
  const setup = JSON.parse(row.setup) as DoublesSetup;
  const events = JSON.parse(row.rallies) as ScoreEvent[];
  return {
    id: row.id, sessionId: row.session_id, courtIndex: row.court_index,
    setup, state: scoreGame(setup, events), rallyCount: events.filter((event) => typeof event === "number").length,
    version: row.version, updatedAt: row.updated_at, ended: Boolean(row.ended),
    ranked: Boolean(row.ranked_profiles),
    avatars: row.player_avatars ? JSON.parse(row.player_avatars) : undefined,
    photoUrls: photoUrls ?? (row.player_photo_urls ? JSON.parse(row.player_photo_urls) : undefined),
    lastChange: events.length ? typeof events.at(-1) === "number" ? "rally" : "manual-score" : undefined,
    battle: row.battle_id && row.battle_status && row.battle_stake
      ? { id: row.battle_id, stake: row.battle_stake, status: row.battle_status, winner: row.battle_winner ?? undefined } : undefined,
  };
}

export async function registeredPlayers(db: Database, sessionId: string): Promise<RegisteredPlayer[]> {
  const { results } = await db.prepare(`
    SELECT r.player, r.name, r.checked_in_at, CASE WHEN linked.id IS NULL THEN g.id END AS profile_id, coalesce(linked.avatar, g.avatar) AS avatar,
      coalesce(linked.skill_level, p.skill_level, g.skill_level) AS skill_level,
      CASE WHEN linked.id IS NULL AND coalesce(a.moderation_status, 'approved') <> 'banned' THEN ${playerPhotoColumn("g.id")} END AS photoUrl,
      CASE WHEN p.player_key IS NULL THEN g.match_category ELSE p.match_category END AS match_category,
      coalesce(a.moderation_status, 'approved') <> 'banned' AS eligible
    FROM play_registrations r
    LEFT JOIN philsa_guest_profiles g ON g.player_key = r.player
    LEFT JOIN philsa_match_preferences p ON p.player_key = r.player
    LEFT JOIN philsa_linked_profiles linked ON linked.id = r.linked_profile_id
    LEFT JOIN philsa_accounts a ON a.player_key = r.player
    WHERE r.session_id = ? ORDER BY r.joined_at, r.player
  `).bind(sessionId).all<RegisteredRow>();
  const used = new Set(results.map((row) => row.name.trim().toLowerCase()));
  const first = new Set<string>();
  return Promise.all(results.map(async (row) => {
    const name = row.name;
    const canonical = name.trim().toLowerCase();
    let label = name;
    if (first.has(canonical)) {
      let occurrence = 2;
      do { label = `${name.slice(0, 33)} (${occurrence++})`; } while (used.has(label.trim().toLowerCase()));
      used.add(label.trim().toLowerCase());
    }
    first.add(canonical);
    return {
      id: await rosterId(sessionId, row.player), key: row.player, name, label, checkedIn: Boolean(row.checked_in_at), games: 0, playing: false,
      profileId: row.profile_id, avatar: row.avatar ?? undefined, photoUrl: row.photoUrl, canRank: Boolean(row.profile_id),
      eligible: Boolean(row.eligible),
      skill: skillLevels.find((level) => level.value === row.skill_level)?.value ?? null, category: matchCategory(row.match_category),
    };
  }));
}

export function gameRoster(stored: string | null, names: string[], roster: RosterPlayer[]): (string | null)[] {
  if (stored) return JSON.parse(stored) as (string | null)[];
  return names.map((name) => {
    const candidates = roster.filter((player) => player.name.toLowerCase() === name.trim().toLowerCase() || player.label.toLowerCase() === name.trim().toLowerCase());
    return candidates.length === 1 ? candidates[0].id : null;
  });
}
