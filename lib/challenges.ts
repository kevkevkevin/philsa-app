export const riyadhOffsetHours = 3;
const weekMs = 7 * 24 * 60 * 60 * 1000;

export const weeklyChallenges = [
  { id: "first-dink", title: "First Dink", description: "Finish one hosted game.", metric: "games", goal: 1, xp: 20 },
  { id: "triple-rally", title: "Triple Rally", description: "Finish three hosted games.", metric: "games", goal: 3, xp: 30 },
  { id: "court-hopper", title: "Court Hopper", description: "Finish a game at two different Open Plays.", metric: "sessions", goal: 2, xp: 40 },
] as const;

export type WeekTotals = { week: string; games: number; sessions: number };
export type WeeklyPlay = {
  startsAt: string;
  resetsAt: string;
  games: number;
  sessions: number;
  streak: number;
  bestStreak: number;
};

export function weekCount(count: number) { return `${count} ${count === 1 ? "week" : "weeks"}`; }

export function weeklyPlay(weeks: WeekTotals[], now: Date): WeeklyPlay {
  const offset = riyadhOffsetHours * 60 * 60 * 1000;
  const sunday = new Date(now.getTime() + offset);
  sunday.setUTCHours(0, 0, 0, 0);
  sunday.setUTCDate(sunday.getUTCDate() - sunday.getUTCDay());
  const start = sunday.getTime();
  const thisWeek = sunday.toISOString().slice(0, 10);
  const totals = weeks.find(({ week }) => week === thisWeek);

  let latest = -Infinity;
  let run = 0;
  let bestStreak = 0;
  for (const { week } of weeks) {
    const played = Date.parse(week);
    if (played > start) break;
    run = played - latest === weekMs ? run + 1 : 1;
    bestStreak = Math.max(bestStreak, run);
    latest = played;
  }

  return {
    startsAt: new Date(start - offset).toISOString(), resetsAt: new Date(start + weekMs - offset).toISOString(),
    games: totals?.games ?? 0, sessions: totals?.sessions ?? 0,
    streak: start - latest <= weekMs ? run : 0, bestStreak,
  };
}
