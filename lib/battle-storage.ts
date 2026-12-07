import type { Database } from "@/db/runtime-types";
import { pointsPerOpenPlay, startingPoints } from "./leaderboard";
import type { BattleInvite, BattlePlayer, ReadyBattle } from "./points-battles";
import type { RegisteredPlayer } from "./hosted-storage";
import { playerPhotoColumn } from "./player-photo";

export function battleBalance(profileId: string) {
  return `(coalesce((SELECT w.balance FROM philsa_battle_balance_baseline w WHERE w.player_id = ${profileId}), ${startingPoints})
    + ${pointsPerOpenPlay} * (SELECT count(*) FROM philsa_open_play_rewards r WHERE r.player_id = ${profileId})
    + coalesce((SELECT sum(CASE
        WHEN balance_battle.status = 'settled' THEN CASE WHEN balance_entry.slot / 2 = balance_battle.winner THEN balance_battle.stake ELSE -balance_battle.stake END
        WHEN balance_battle.status = 'live' OR (balance_battle.status = 'offered' AND balance_battle.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now') AND balance_entry.accepted_at IS NOT NULL) THEN -balance_battle.stake
        ELSE 0 END)
      FROM philsa_battle_players balance_entry JOIN philsa_points_battles balance_battle ON balance_battle.id = balance_entry.battle_id
      WHERE balance_entry.player_id = ${profileId}), 0))`;
}

export const eligibleBattlePlayers = `SELECT p.id FROM philsa_guest_profiles p JOIN play_registrations r ON r.player = p.player_key
  JOIN philsa_accounts a ON a.player_key = p.player_key WHERE r.session_id = ? AND r.linked_profile_id IS NULL AND a.moderation_status <> 'banned'`;

export async function battleInbox(db: Database, playerId: string) {
  const { results } = await db.prepare(`WITH inbox AS (
      SELECT b.*, coalesce(s.title, 'Open play') AS title, m.court_index AS courtIndex, s.venue,
        coalesce(json_extract(s.courts_json, '$[' || m.court_index || ']'), s.court) AS courtName
      FROM philsa_battle_players yours
      JOIN philsa_points_battles b ON b.id = yours.battle_id LEFT JOIN play_sessions s ON s.id = b.session_id
      LEFT JOIN play_court_matches m ON m.session_id = b.session_id AND m.id = b.match_id
        AND b.status = 'live' AND s.ended_at IS NULL AND m.completed = 0 AND m.ended = 0
      WHERE yours.player_id = ?
      ORDER BY m.court_index IS NOT NULL DESC, (b.status = 'offered' AND b.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')) DESC, b.created_at DESC LIMIT 30
    ) SELECT i.id, i.session_id AS sessionId, i.title, i.stake, i.created_by AS creatorId,
      CASE WHEN i.status = 'offered' AND i.expires_at <= strftime('%Y-%m-%dT%H:%M:%fZ','now') THEN 'expired' ELSE i.status END AS status,
      i.winner, i.expires_at AS expiresAt, i.courtIndex, i.courtName, i.venue, bp.player_id AS playerId, bp.accepted_at AS accepted, bp.slot / 2 AS team,
      p.display_name AS name, p.avatar, ${playerPhotoColumn("p.id")} AS photoUrl FROM inbox i JOIN philsa_battle_players bp ON bp.battle_id = i.id
      JOIN philsa_guest_profiles p ON p.id = bp.player_id
      ORDER BY i.courtIndex IS NOT NULL DESC, (i.status = 'offered' AND i.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')) DESC, i.created_at DESC, i.id, bp.slot`)
    .bind(playerId).all<Omit<BattleInvite, "players" | "court"> & {
      playerId: string; name: string; avatar: BattlePlayer["avatar"]; photoUrl: string | null; accepted: string | null; team: BattleInvite["players"][number]["team"];
      courtIndex: number | null; courtName: string | null; venue: string | null;
    }>();
  const inbox = new Map<string, BattleInvite>();
  for (const { playerId: id, name, avatar, photoUrl, accepted, team, courtIndex, courtName, venue, ...battle } of results) {
    const court = courtIndex !== null && courtName && venue ? { index: courtIndex, name: courtName, venue } : undefined;
    const entry = inbox.get(battle.id) ?? { ...battle, court, players: [] };
    entry.players.push({ id, name, avatar, photoUrl, team, accepted: Boolean(accepted), isYou: id === playerId });
    inbox.set(entry.id, entry);
  }
  return [...inbox.values()];
}

export async function readyBattles(db: Database, sessionId: string, roster: RegisteredPlayer[]) {
  const { results } = await db.prepare(`SELECT b.id, b.stake, bp.player_id AS playerId FROM philsa_points_battles b
    JOIN philsa_battle_players bp ON bp.battle_id = b.id WHERE b.session_id = ? AND b.status = 'offered'
    AND b.expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')
    AND 4 = (SELECT count(*) FROM philsa_battle_players consent WHERE consent.battle_id = b.id AND consent.accepted_at IS NOT NULL)
    ORDER BY b.created_at, b.id, bp.slot`).bind(sessionId).all<{ id: string; stake: number; playerId: string }>();
  const rosterIds = new Map(roster.filter((player) => player.eligible).map((player) => [player.profileId, player.id]));
  const battles = new Map<string, ReadyBattle>();
  for (const { id, stake, playerId } of results) {
    const rosterId = rosterIds.get(playerId);
    if (!rosterId) continue;
    const battle = battles.get(id) ?? { id, stake, rosterIds: [] };
    battle.rosterIds.push(rosterId);
    battles.set(id, battle);
  }
  return [...battles.values()].filter((battle) => battle.rosterIds.length === 4);
}
