export type Team = 0 | 1;
export type PlayerIndex = 0 | 1 | 2 | 3;
export type Score = [number, number];
export type Side = "right" | "left";
export type StartingPosition = {
  score: Score;
  server: PlayerIndex;
  receiver: PlayerIndex;
  turn: 1 | 2;
  side: Side;
};
export type DoublesSetup = {
  players: [string, string, string, string];
  target: 11 | 15 | 21;
  start: StartingPosition;
};
export type DoublesState = {
  score: Score;
  server: PlayerIndex;
  turn: 1 | 2;
  event?: "point" | "second-server" | "side-out";
};
export type ScoreEntry = Pick<DoublesState, "score" | "server" | "turn">;
export type ScoreEvent = Team | ScoreEntry;

export const partner: Record<PlayerIndex, PlayerIndex> = { 0: 1, 1: 0, 2: 3, 3: 2 };
export const otherTeam: Record<Team, Team> = { 0: 1, 1: 0 };
export const targets = [11, 15, 21] as const;

export function playerTeam(player: PlayerIndex): Team {
  return player < 2 ? 0 : 1;
}

export function gameWinner(score: Score, target: number): Team | null {
  if (score[0] >= target && score[0] - score[1] >= 2) return 0;
  if (score[1] >= target && score[1] - score[0] >= 2) return 1;
  return null;
}

function rightPlayer(start: StartingPosition, team: Team, score: Score): PlayerIndex {
  const startingPlayer = playerTeam(start.server) === team ? start.server : start.receiver;
  // Each team's own points determine which of its players is on the right.
  const sameSide = start.score[team] % 2 === score[team] % 2;
  return sameSide === (start.side === "right") ? startingPlayer : partner[startingPlayer];
}

export function positions(setup: DoublesSetup, state: DoublesState) {
  const serving = playerTeam(state.server);
  const receiving = otherTeam[serving];
  const rightA = rightPlayer(setup.start, 0, state.score);
  const rightB = rightPlayer(setup.start, 1, state.score);
  const right = serving === 0 ? rightA : rightB;
  const receivingRight = receiving === 0 ? rightA : rightB;
  const side: Side = state.server === right ? "right" : "left";
  return {
    serving, receiving, side,
    receiver: side === "right" ? receivingRight : partner[receivingRight],
    lanes: [
      { team: 0, side: "left", player: partner[rightA] },
      { team: 1, side: "right", player: rightB },
      { team: 0, side: "right", player: rightA },
      { team: 1, side: "left", player: partner[rightB] },
    ] as const,
    call: `${state.score[serving]}–${state.score[receiving]}–${state.turn}`,
  };
}

export function recordRally(setup: DoublesSetup, state: DoublesState, winner: Team): DoublesState {
  if (gameWinner(state.score, setup.target) !== null) return state;
  const serving = playerTeam(state.server);
  if (serving === winner) {
    const score: Score = [...state.score];
    score[serving]++;
    return { ...state, score, event: "point" };
  }
  if (state.turn === 1) return { ...state, server: partner[state.server], turn: 2, event: "second-server" };
  return { ...state, server: rightPlayer(setup.start, winner, state.score), turn: 1, event: "side-out" };
}

export function scoreGame(setup: DoublesSetup, events: readonly ScoreEvent[]): DoublesState {
  return events.reduce<DoublesState>((state, event) => typeof event === "number" ? recordRally(setup, state, event) : event, {
    score: [...setup.start.score], server: setup.start.server, turn: setup.start.turn,
  });
}

export function readScoreEntry(input: unknown, target: DoublesSetup["target"]): ScoreEntry {
  const entry = input as Partial<ScoreEntry> | null | undefined;
  const { score, server, turn } = entry ?? {};
  if (!Array.isArray(score) || score.length !== 2 || score.some((points) => !Number.isInteger(points) || points < 0 || points > 9999)) {
    throw new Error("Enter a whole-number score from 0 to 9999 for each team.");
  }
  if ((server !== 0 && server !== 1 && server !== 2 && server !== 3) || (turn !== 1 && turn !== 2)) {
    throw new Error("Choose the serving player and server number.");
  }
  const winner = gameWinner(score, target);
  if (winner !== null && score[winner] !== Math.max(target, score[otherTeam[winner]] + 2)) {
    throw new Error(`Enter the final score at ${target} points or the first two-point lead after deuce.`);
  }
  return { score, server, turn };
}

export function readSetup(input: unknown): DoublesSetup {
  if (!input || typeof input !== "object") throw new Error("Enter the match lineup and scoring details.");
  const { players, target, start } = input as DoublesSetup;
  if (!Array.isArray(players) || players.length !== 4 || players.some((name) => typeof name !== "string" || !name.trim() || name.length > 40)) {
    throw new Error("Enter four player names, up to 40 characters each.");
  }
  const names = players.map((name) => name.trim()) as DoublesSetup["players"];
  if (new Set(names.map((name) => name.toLowerCase())).size !== 4) throw new Error("Use a distinct name for each player.");
  if (!targets.includes(target) || !start || !Array.isArray(start.score) || start.score.length !== 2 ||
      start.score.some((value) => !Number.isInteger(value) || value < 0 || value > 9999) ||
      ![0, 1, 2, 3].includes(start.server) || ![0, 1, 2, 3].includes(start.receiver) ||
      playerTeam(start.server) === playerTeam(start.receiver) || ![1, 2].includes(start.turn) ||
      !["right", "left"].includes(start.side)) throw new Error("Check the target, score, and starting positions.");
  return { players: names, target, start: { score: start.score, server: start.server, receiver: start.receiver, turn: start.turn, side: start.side } };
}
