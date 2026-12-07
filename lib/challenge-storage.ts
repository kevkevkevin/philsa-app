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

export async function readWeeklyPlay(db: Database, profileId: string, now: Date) {
  const { results } = await db.prepare(`SELECT * FROM (${playByWeek("?")}) WHERE week IS NOT NULL ORDER BY week`)
    .bind(profileId).all<WeekTotals>();
  return weeklyPlay(results, now);
}
