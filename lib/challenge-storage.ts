import type { Database } from "@/db/runtime-types";
import { riyadhOffsetHours, weeklyChallenges, weeklyPlay, type WeekTotals } from "./challenges";
import { xpPerGame } from "./points-battles";

const localTime = `completed_at, '+${riyadhOffsetHours} hours'`;
const weekStart = `date(${localTime}, '-' || strftime('%w', ${localTime}) || ' days')`;

function playByWeek(profile: string) {
  return `SELECT ${weekStart} AS week, count(*) AS games, count(DISTINCT session_id) AS sessions
    FROM philsa_completed_game_xp WHERE player_id = ${profile} GROUP BY ${weekStart}`;
}

const challengeXp = weeklyChallenges.map(({ metric, goal, xp }) =>
  `CASE WHEN weekly.${metric} >= ${goal} THEN ${xp} ELSE 0 END`).join(" + ");

export function playerXp(profile: string) {
  return `(SELECT coalesce(sum(weekly.games * ${xpPerGame} + CASE WHEN weekly.week IS NULL THEN 0 ELSE ${challengeXp} END), 0)
    FROM (${playByWeek(profile)}) AS weekly)`;
}

export async function openPlayXp(db: Database, profileId: string, sessionId: string) {
  // The game that reaches a goal gets the bonus, even if several Open Plays contribute.
  const chronological = "ORDER BY completed_at, session_id, match_id";
  const bonuses = weeklyChallenges.map(({ metric, goal, xp }) =>
    `CASE WHEN ${metric} = ${goal}${metric === "sessions" ? " AND session_game = 1" : ""} THEN ${xp} ELSE 0 END`).join(" + ");
  const row = await db.prepare(`WITH events AS (
      SELECT session_id, match_id, completed_at, ${weekStart} AS week FROM philsa_completed_game_xp WHERE player_id = ?
    ), first_games AS (
      SELECT *, row_number() OVER (PARTITION BY week, session_id ${chronological}) AS session_game FROM events
    ), totals AS (
      SELECT *, row_number() OVER (PARTITION BY week ${chronological}) AS games,
        sum(session_game = 1) OVER (PARTITION BY week ${chronological} ROWS UNBOUNDED PRECEDING) AS sessions FROM first_games
    )
    SELECT count(*) * ${xpPerGame} AS matchXp, coalesce(sum(CASE WHEN week IS NULL THEN 0 ELSE ${bonuses} END), 0) AS challengeXp
    FROM totals WHERE session_id = ?`).bind(profileId, sessionId).first<{ matchXp: number; challengeXp: number }>();
  return row ?? { matchXp: 0, challengeXp: 0 };
}

export async function readPlayProgress(db: Database, profileId: string, rankedWins: number, now: Date) {
  const [history, battles] = await Promise.all([
    db.prepare(`${playByWeek("?")} ORDER BY week`).bind(profileId).all<Omit<WeekTotals, "week"> & { week: string | null }>(),
    db.prepare(`SELECT count(*) AS wins FROM philsa_battle_players bp JOIN philsa_points_battles b ON b.id = bp.battle_id
      WHERE bp.player_id = ? AND b.status = 'settled' AND b.winner = bp.slot / 2`).bind(profileId).first<{ wins: number }>(),
  ]);
  const weeks = history.results.filter((entry): entry is WeekTotals => entry.week !== null);
  const weekly = weeklyPlay(weeks, now);
  return { weekly, achievements: {
    games: history.results.reduce((sum, entry) => sum + entry.games, 0), rankedWins, bestStreak: weekly.bestStreak,
    weeklySweeps: weeks.filter((entry) => weeklyChallenges.every(({ metric, goal }) => entry[metric] >= goal)).length,
    battleWins: battles?.wins ?? 0,
  } };
}
