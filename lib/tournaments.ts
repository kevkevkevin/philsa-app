import { gameWinner, playerTeam, readScoreEntry, scoreGame, targets, type DoublesSetup, type PlayerIndex, type Score, type ScoreEntry, type ScoreEvent, type Team } from "./side-out";
import { uuidPattern } from "./guest";
import type { LiveMatch } from "./live-matches";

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
export type TournamentOfficial = { id: string; name: string; username: string };
export type TournamentCourtScorer = { court: string; name: string; playerId?: string };
type TournamentScoring = { start: Pick<DoublesSetup["start"], "score" | "server" | "receiver">; events: ScoreEvent[] };
export type TournamentMatch = {
  id: number; round: number; teams: [number | null, number | null]; from?: [number, number];
  status: "waiting" | "live" | "final" | "bye"; court: string; score: Score;
  startedAt: string | null; finishedAt: string | null; winner: number | null;
  scoring?: TournamentScoring; revision?: number;
};
export type TournamentOverview = { title: string; venue: string; format: TournamentFormat; target: DoublesSetup["target"] };
export type TournamentSetup = TournamentOverview & { teams: TournamentTeam[]; entries?: TournamentEntries };
export type TournamentSummary = Omit<TournamentOverview, "target"> & {
  id: string; status: TournamentStatus; startedAt: string | null; endedAt: string | null; version: number;
};
export type Tournament = TournamentSummary & Pick<TournamentSetup, "target" | "teams" | "entries"> & {
  matches: TournamentMatch[]; courtScorers?: TournamentCourtScorer[]; scoringCourts?: string[]; winnerPhotos?: Record<number, string>;
};
export type TournamentFeed = { tournaments: TournamentSummary[]; tournament: Tournament | null };
export type TournamentEntrant = { name: string; username: string; club: string };
export type TournamentStartAction = { action: "start-match"; matchId: number; matchVersion: number; court: string; server: PlayerIndex; receiver: PlayerIndex };
export type TournamentScoreAction = { matchId: number; matchVersion: number } & (
  { action: "rally"; winner: Team } | { action: "set-score"; entry: ScoreEntry } | { action: "undo" | "finish-match" }
);
export function isTournamentScoreAction(action: unknown) {
  return action === "rally" || action === "set-score" || action === "undo" || action === "save-score" || action === "finish-match";
}

export class TournamentProblem extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}

function field(value: unknown, limit: number, label: string, optional = false) {
  const cleaned = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (cleaned.length > limit || (!optional && !cleaned)) throw new TournamentProblem(`Enter ${label} of up to ${limit} characters.`);
  return cleaned;
}

export const readTournamentCourt = (value: unknown) => field(value, 40, "a court name");
export const tournamentCourtKey = (court: string) => court.toLowerCase();
export function tournamentCourtScorer(tournament: Tournament, court: string) {
  return tournament.courtScorers?.find((entry) => tournamentCourtKey(entry.court) === tournamentCourtKey(court));
}
export function tournamentCourtNames(tournament: Tournament) {
  return [...new Set([...(tournament.courtScorers ?? []).map(({ court }) => court), ...tournament.matches.flatMap(({ court }) => court ? [court] : [])])];
}

export function tournamentLineup(tournament: Tournament, match: TournamentMatch): DoublesSetup["players"] | undefined {
  const first = tournament.teams.find(({ id }) => id === match.teams[0]);
  const second = tournament.teams.find(({ id }) => id === match.teams[1]);
  if (first && second) return [first.players[0].name, first.players[1].name, second.players[0].name, second.players[1].name];
}

function scoringFor(match: TournamentMatch): TournamentScoring {
  return match.scoring ?? { start: { score: match.score, server: 0, receiver: 2 }, events: [] };
}

export function tournamentCourtMatch(tournament: Tournament, match: TournamentMatch): LiveMatch | undefined {
  const players = tournamentLineup(tournament, match);
  if (!players || !match.startedAt) return;
  const { events, start } = scoringFor(match);
  const setup: DoublesSetup = { players, target: tournament.target, start: { ...start, turn: 2, side: "right" } };
  return { id: `${tournament.id}:${match.id}`, sessionId: tournament.id, courtIndex: 0, setup, state: scoreGame(setup, events),
    rallyCount: events.filter((event) => typeof event === "number").length, version: match.revision ?? 0,
    updatedAt: match.finishedAt ?? match.startedAt, ended: match.status === "final" || tournament.status !== "live",
    lastChange: events.length ? typeof events.at(-1) === "number" ? "rally" : "manual-score" : undefined };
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
    const name = readTournamentCourt(data.court);
    const court = tournamentCourtScorer(tournament, name)?.court ?? name;
    if (tournament.matches.some((other) => other.status === "live" && other.teams.some((team) => match.teams.includes(team)))) {
      throw new TournamentProblem("A pair is already playing another match.", 409);
    }
    if (tournament.matches.some((other) => other.status === "live" && tournamentCourtKey(other.court) === tournamentCourtKey(court))) {
      throw new TournamentProblem("This court already has a live match.", 409);
    }
    const server = data.server === undefined ? 0 : data.server;
    const receiver = data.receiver === undefined ? 2 : data.receiver;
    const validSeat = (value: unknown): value is PlayerIndex => value === 0 || value === 1 || value === 2 || value === 3;
    if (!validSeat(server) || !validSeat(receiver) || playerTeam(server) === playerTeam(receiver)) {
      throw new TournamentProblem("Choose a first server and a receiver from opposite pairs.");
    }
    changed = { ...match, status: "live", court, startedAt: now, scoring: { start: { score: [0, 0], server, receiver }, events: [] } };
  } else {
    if (match.status !== "live") throw new TournamentProblem("Start the match before recording a score.", 409);
    changed = applyTournamentScore(tournament, match, data, now);
  }
  changed.revision = (match.revision ?? 0) + 1;
  return advanceBracket(tournament.matches.map((row) => row.id === changed.id ? changed : row));
}

function applyTournamentScore(tournament: Tournament, match: TournamentMatch, data: Record<string, unknown>, now: string): TournamentMatch {
  const court = tournamentCourtMatch(tournament, match);
  if (!court) throw new TournamentProblem("The match lineup is unavailable.", 409);
  const { start, events: previous } = scoringFor(match);
  const events = [...previous];
  const legacyScore = data.action === "save-score" || (data.action === "finish-match" && data.score !== undefined);
  if (data.action === "undo") {
    if (!events.length) throw new TournamentProblem("There are no score changes to undo.", 409);
    events.pop();
  } else if (data.action === "rally") {
    if (data.winner !== 0 && data.winner !== 1) throw new TournamentProblem("Choose the pair that won the rally.");
    if (gameWinner(court.state.score, tournament.target) !== null) throw new TournamentProblem("A pair has won. Confirm the result or undo the last rally.", 409);
    events.push(data.winner);
  } else if (data.action === "set-score" || legacyScore) {
    try {
      events.push(readScoreEntry(legacyScore ? { ...court.state, score: data.score } : data.entry, tournament.target));
    } catch (error) { throw new TournamentProblem(error instanceof Error ? error.message : "Check the score."); }
  }
  if (events.length > 3000) throw new TournamentProblem("This match has reached its score entry limit.", 409);
  const state = scoreGame(court.setup, events);
  const { score, server, turn } = state;
  if (data.action === "finish-match") {
    const side = gameWinner(score, tournament.target);
    if (side === null) throw new TournamentProblem(`A winning pair must reach ${tournament.target} and lead by two.`);
    return { ...match, score, status: "final", winner: match.teams[side], finishedAt: now, scoring: { start, events: [{ score, server, turn }] } };
  }
  return { ...match, score, scoring: { start, events } };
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
