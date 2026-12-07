import { gameWinner, targets, type DoublesSetup, type Score } from "./side-out";
import { uuidPattern } from "./guest";

export const tournamentFormats = { "round-robin": "Round robin", "single-elimination": "Single elimination" } as const;
export const maxTournamentPairs = 16;
export type TournamentFormat = keyof typeof tournamentFormats;
export type TournamentStatus = "draft" | "live" | "completed" | "cancelled";
export type TournamentPlayer = { name: string; club: string };
export type TournamentTeam = { id: number; name: string; players: [TournamentPlayer, TournamentPlayer]; entryId?: number };
export type TournamentEntryMode = "clubs" | "teams";
export type TournamentGroup = { id: number; name: string; clubId?: string };
export type TournamentEntries = { mode: TournamentEntryMode; groups: TournamentGroup[] };
export type TournamentClub = { id: string; name: string; city: string };
export type TournamentMatch = {
  id: number; round: number; teams: [number | null, number | null]; from?: [number, number];
  status: "waiting" | "live" | "final" | "bye"; court: string; score: Score;
  startedAt: string | null; finishedAt: string | null; winner: number | null;
};
export type TournamentOverview = { title: string; venue: string; format: TournamentFormat; target: DoublesSetup["target"] };
export type TournamentSetup = TournamentOverview & { teams: TournamentTeam[]; entries?: TournamentEntries };
export type TournamentSummary = Omit<TournamentOverview, "target"> & {
  id: string; status: TournamentStatus; startedAt: string | null; endedAt: string | null; version: number;
};
export type Tournament = TournamentSummary & Pick<TournamentSetup, "target" | "teams" | "entries"> & { matches: TournamentMatch[] };
export type TournamentFeed = { tournaments: TournamentSummary[]; tournament: Tournament | null };
export type TournamentEntrant = { name: string; username: string; club: string };

export class TournamentProblem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function field(value: unknown, limit: number, label: string, optional = false) {
  const cleaned = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (cleaned.length > limit || (!optional && !cleaned)) throw new TournamentProblem(`Enter ${label} of up to ${limit} characters.`);
  return cleaned;
}

export function readTournamentOverview(input: unknown): TournamentOverview {
  const draft = input as Partial<TournamentOverview> | null;
  const format = draft?.format;
  const target = draft?.target;
  if (format !== "round-robin" && format !== "single-elimination") throw new TournamentProblem("Choose a tournament format.");
  if (!target || !targets.includes(target)) throw new TournamentProblem("Choose a game target of 11, 15, or 21.");
  return { title: field(draft?.title, 80, "a tournament name"), venue: field(draft?.venue, 120, "a venue"), format, target };
}

export function readTournamentEntries(input: unknown): TournamentEntries {
  const draft = input as Partial<TournamentEntries> | null;
  const mode = draft?.mode;
  if (mode !== "clubs" && mode !== "teams") throw new TournamentProblem("Choose Clubs or Teams.");
  if (!Array.isArray(draft?.groups) || draft.groups.length < 2 || draft.groups.length > maxTournamentPairs) {
    throw new TournamentProblem(`Add 2 to ${maxTournamentPairs} ${mode}.`);
  }
  const groups = draft.groups.map((group): TournamentGroup => {
    if (!Number.isSafeInteger(group?.id) || group.id < 1) throw new TournamentProblem("Choose valid tournament entries.");
    const name = field(group.name, 70, mode === "clubs" ? "a club name" : "a team name");
    const clubId = group.clubId;
    if (clubId !== undefined && (mode !== "clubs" || typeof clubId !== "string" || !uuidPattern.test(clubId))) {
      throw new TournamentProblem("Choose a valid registered club.");
    }
    return { id: group.id, name, clubId };
  });
  const clubIds = groups.flatMap(({ clubId }) => clubId ? [clubId] : []);
  if (new Set(groups.map(({ id }) => id)).size !== groups.length || new Set(clubIds).size !== clubIds.length ||
      new Set(groups.map(({ name }) => name.toLowerCase())).size !== groups.length) {
    throw new TournamentProblem(`Give each of the ${mode} its own entry and name.`);
  }
  return { mode, groups };
}

export function readTournamentSetup(input: unknown): TournamentSetup {
  const overview = readTournamentOverview(input);
  const draft = input as TournamentSetup;
  const entries = draft.entries === undefined ? undefined : readTournamentEntries(draft.entries);
  if (!Array.isArray(draft?.teams) || draft.teams.length < 2 || draft.teams.length > maxTournamentPairs) {
    throw new TournamentProblem(`Add 2 to ${maxTournamentPairs} doubles pairs.`);
  }
  const groupCounts = new Map<number, number>();
  const teams = draft.teams.map((entry, index): TournamentTeam => {
    const { name, players, entryId } = entry ?? {};
    const group = entries?.groups.find(({ id }) => id === entryId);
    if (entries && !group) throw new TournamentProblem(`Assign Pair ${index + 1} to a ${entries.mode === "clubs" ? "club" : "team"}.`);
    if (!Array.isArray(players) || players.length !== 2) throw new TournamentProblem(`Add two players for Pair ${index + 1}.`);
    const player = (entry: Partial<TournamentPlayer> | null): TournamentPlayer => ({
      name: field(entry?.name, 70, "a player name"), club: entries?.mode === "clubs" && group ? group.name : field(entry?.club, 70, "a club", true),
    });
    const pairNumber = group ? (groupCounts.get(group.id) ?? 0) + 1 : 0;
    if (group) groupCounts.set(group.id, pairNumber);
    const pairName = entries?.mode === "teams" && group ? group.name : field(name, 70, "a pair name", true) ||
      (group ? `${group.name.slice(0, 66)} ${pairNumber}` : `Pair ${index + 1}`);
    return { id: index + 1, name: pairName, players: [player(players[0]), player(players[1])], entryId: group?.id };
  });
  if (entries?.groups.some(({ id }) => !groupCounts.has(id) || (entries.mode === "teams" && groupCounts.get(id) !== 1))) {
    throw new TournamentProblem(entries.mode === "clubs" ? "Add at least one doubles pair to every club." : "Add one doubles pair to every team.");
  }
  const names = teams.flatMap(({ players }) => players.map(({ name }) => name.toLowerCase()));
  if (new Set(names).size !== names.length) throw new TournamentProblem("Use a different player name in each roster spot. Add a username to distinguish players with the same name.");
  if (new Set(teams.map(({ name }) => name.toLowerCase())).size !== teams.length) throw new TournamentProblem("Give each pair a distinct name.");
  return { ...overview, teams, entries };
}

export function makeBracket(teams: TournamentTeam[], format: TournamentFormat): TournamentMatch[] {
  const matches: TournamentMatch[] = [];
  const add = (round: number, teams: TournamentMatch["teams"], from?: TournamentMatch["from"]) => {
    const bye = !from && (teams[0] === null || teams[1] === null);
    const match: TournamentMatch = { id: matches.length + 1, round, teams, from, status: bye ? "bye" : "waiting",
      score: [0, 0], court: "", startedAt: null, finishedAt: null, winner: bye ? teams[0] ?? teams[1] : null };
    matches.push(match);
    return match.id;
  };
  if (format === "round-robin") {
    const cycle: (number | null)[] = teams.map(({ id }) => id);
    if (cycle.length % 2) cycle.push(null);
    for (let round = 1; round < cycle.length; round++) {
      for (let i = 0; i < cycle.length / 2; i++) {
        const a = cycle[i], b = cycle[cycle.length - 1 - i];
        if (a !== null && b !== null) add(round, [a, b]);
      }
      cycle.splice(1, 0, cycle.pop()!);
    }
    return matches;
  }

  let seeds = [1, 2];
  while (seeds.length < teams.length) {
    const opposite = 2 * seeds.length + 1;
    seeds = seeds.flatMap((seed) => [seed, opposite - seed]);
  }
  let previous: number[] = [];
  for (let i = 0; i < seeds.length; i += 2) previous.push(add(1, [teams[seeds[i] - 1]?.id ?? null, teams[seeds[i + 1] - 1]?.id ?? null]));
  for (let round = 2; previous.length > 1; round++) {
    const next: number[] = [];
    for (let i = 0; i < previous.length; i += 2) next.push(add(round, [null, null], [previous[i], previous[i + 1]]));
    previous = next;
  }
  return advanceBracket(matches);
}

function advanceBracket(matches: TournamentMatch[]) {
  const winners = new Map(matches.map(({ id, winner }) => [id, winner]));
  return matches.map((match): TournamentMatch => match.from ? {
    ...match, teams: [winners.get(match.from[0]) ?? null, winners.get(match.from[1]) ?? null],
  } : match);
}

export function updateTournamentMatch(tournament: Tournament, data: Record<string, unknown>, now: string) {
  const match = tournament.matches.find(({ id }) => id === data.matchId);
  if (!match) throw new TournamentProblem("Match not found.", 404);
  if (match.teams[0] === null || match.teams[1] === null) throw new TournamentProblem("Both pairs must be decided first.", 409);
  let changed: TournamentMatch;
  if (data.action === "start-match") {
    if (match.status !== "waiting") throw new TournamentProblem("This match has already started.", 409);
    const court = field(data.court, 40, "a court name");
    if (tournament.matches.some((other) => other.status === "live" && other.teams.some((team) => match.teams.includes(team)))) {
      throw new TournamentProblem("A pair is already playing another match.", 409);
    }
    if (tournament.matches.some((other) => other.status === "live" && other.court.toLowerCase() === court.toLowerCase())) {
      throw new TournamentProblem("This court already has a live match.", 409);
    }
    changed = { ...match, status: "live", court, startedAt: now };
  } else {
    if (match.status !== "live") throw new TournamentProblem("Start the match before recording a score.", 409);
    const input = data.score;
    if (!Array.isArray(input) || input.length !== 2 || input.some((point) => !Number.isInteger(point) || point < 0 || point > 999)) {
      throw new TournamentProblem("Enter two whole-number scores from 0 to 999.");
    }
    const score: Score = [input[0], input[1]];
    const side = gameWinner(score, tournament.target);
    if (side !== null && score[side] !== Math.max(tournament.target, score[1 - side] + 2)) {
      throw new TournamentProblem("Enter the score at the first winning point.");
    }
    if (data.action === "finish-match") {
      if (side === null) throw new TournamentProblem(`A winning pair must reach ${tournament.target} and lead by two.`);
      changed = { ...match, score, status: "final", winner: match.teams[side], finishedAt: now };
    } else changed = { ...match, score };
  }
  return advanceBracket(tournament.matches.map((row) => row.id === changed.id ? changed : row));
}

export function pairStats(tournament: Tournament) {
  const entries = tournament.teams.map((team) => ({ team, wins: 0, losses: 0, scored: 0, allowed: 0, seconds: 0 }));
  for (const match of tournament.matches) {
    if (match.status !== "final") continue;
    match.teams.forEach((id, side) => {
      const entry = id === null ? undefined : entries[id - 1];
      if (!entry) return;
      if (match.winner === id) entry.wins++;
      else entry.losses++;
      entry.scored += match.score[side];
      entry.allowed += match.score[1 - side];
      entry.seconds += matchSeconds(match);
    });
  }
  return tournament.format === "round-robin" ? entries.sort((a, b) => b.wins - a.wins || (b.scored - b.allowed) - (a.scored - a.allowed) || b.scored - a.scored) : entries;
}

export function tournamentWinners(tournament: Tournament) {
  if (tournament.status !== "completed") return [];
  if (tournament.format === "single-elimination") return tournament.teams.filter(({ id }) => tournament.matches.at(-1)?.winner === id);
  const stats = pairStats(tournament);
  const [first] = stats;
  return stats.filter(({ wins, scored, allowed }) => wins === first.wins && scored === first.scored && allowed === first.allowed).map(({ team }) => team);
}

export function matchSeconds(match: TournamentMatch, now = Date.now()) {
  if (!match.startedAt) return 0;
  return Math.max(0, Math.floor(((match.finishedAt ? Date.parse(match.finishedAt) : now) - Date.parse(match.startedAt)) / 1000));
}

export function durationLabel(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
