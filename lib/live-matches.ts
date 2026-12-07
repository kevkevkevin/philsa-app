import { maxSessionCourts } from "./play";
import { gameWinner, type DoublesSetup, type DoublesState, type ScoreEntry, type Team } from "./side-out";
import type { BattleCourt } from "./points-battles";

export const liveWindow = 12 * 60 * 60 * 1000;

export type LiveMatch = {
  id: string;
  sessionId: string;
  courtIndex: number;
  setup: DoublesSetup;
  state: DoublesState;
  rallyCount: number;
  version: number;
  updatedAt: string;
  ended: boolean;
  ranked?: boolean;
  avatars?: (string | null)[];
  photoUrls?: (string | null)[];
  lastChange?: "rally" | "manual-score";
  battle?: BattleCourt;
};

export type LiveMatchAction =
  | { action: "start"; id: string; setup: Omit<DoublesSetup, "players">; rosterIds: string[]; battleId?: string }
  | { action: "rally"; id: string; winner: Team }
  | { action: "set-score"; id: string; entry: ScoreEntry }
  | { action: "undo" | "end" | "settle-battle"; id: string };

export function matchStatus(match: LiveMatch) {
  return gameWinner(match.state.score, match.setup.target) !== null ? "Final" : match.ended ? "Ended" : "Live";
}

export function courtIndexValid(index: unknown): index is number {
  return typeof index === "number" && Number.isInteger(index) && index >= 0 && index < maxSessionCourts;
}
