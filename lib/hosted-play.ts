import type { MatchCategory, PlayerAvatar, PlayerSkill } from "./players";
import type { LiveMatch } from "./live-matches";
import type { ReadyBattle } from "./points-battles";

export type HostedPlay = {
  id: string;
  title: string;
  venue: string;
  startsAt: string;
  endedAt: string | null;
  courts: string[];
  capacity: number;
  playerCount: number;
};

export type RosterPlayer = {
  id: string;
  name: string;
  label: string;
  skill: PlayerSkill | null;
  category: MatchCategory | null;
  checkedIn: boolean;
  games: number;
  playing: boolean;
  avatar?: PlayerAvatar;
  photoUrl?: string | null;
  canRank?: boolean;
  host?: boolean;
  eligible?: boolean;
};

export type HostedCourt = { index: number; name: string; version: number; status: "Ready" | "Live" | "Final" | "Ended"; match?: LiveMatch; score?: LiveMatch["state"]["score"] };

export type HostedDashboard = { session: HostedPlay; roster: RosterPlayer[]; courts: HostedCourt[]; games: number; scorerId: string | null; battles: ReadyBattle[] };

export const rosterIdPattern = /^[0-9a-f]{32}$/;

export function availablePlayers(roster: RosterPlayer[], category: MatchCategory | "") {
  return roster.filter((player) => player.eligible !== false && player.checkedIn && !player.playing && (!category || player.category === category));
}

const rating = (player: RosterPlayer) => player.skill ?? 3;

export function suggestLineup(available: RosterPlayer[]): RosterPlayer[] {
  if (available.length < 4) return [];
  const ordered = [...available].sort((a, b) => a.games - b.games);
  const cutoff = ordered[3].games;
  const priority = ordered.filter((player) => player.games < cutoff);
  const tied = ordered.filter((player) => player.games === cutoff).sort((a, b) => rating(a) - rating(b));
  const needed = 4 - priority.length;
  let selected: RosterPlayer[] = [];
  let bestSpread = Infinity;
  for (let i = 0; i <= tied.length - needed; i++) {
    const candidates = [...priority, ...tied.slice(i, i + needed)];
    const values = candidates.map(rating);
    const spread = Math.max(...values) - Math.min(...values);
    if (spread < bestSpread) { selected = candidates; bestSpread = spread; }
  }

  const [a, b, c, d] = selected;
  const options = [[a, b, c, d], [a, c, b, d], [a, d, b, c]];
  const difference = ([one, two, three, four]: RosterPlayer[]) =>
    Math.abs(rating(one) + rating(two) - rating(three) - rating(four));
  return options.reduce((best, option) => difference(option) < difference(best) ? option : best);
}
