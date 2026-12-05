import type { Score } from "./side-out";

export type Match = {
  venue: string; court: string; players: string[]; server: number; receiver: number;
  target: number; points: (0 | 1)[]; live: boolean; sessionId?: string;
  id?: string; lastScoredAt?: string; recordedBy?: string;
};

const legacyMatchKey = "philsa.match.v1";
const matchKey = "philsa.match.v2";

function matchStorageKey(sessionId?: string, courtIndex = 0) {
  return sessionId ? `${matchKey}:${sessionId}:${courtIndex}` : `${matchKey}:standalone`;
}

export function readSavedMatch(sessionId?: string, courtIndex = 0) {
  try {
    const saved = localStorage.getItem(matchStorageKey(sessionId, courtIndex));
    const legacy = courtIndex === 0 ? localStorage.getItem(legacyMatchKey) : null;
    const source = saved ?? legacy;
    if (!source) return null;
    const match = JSON.parse(source) as Match | null;
    if (!match || match.sessionId !== sessionId || match.players?.length !== 4 || !Array.isArray(match.points)) return null;
    return match;
  } catch {
    return null;
  }
}

export function matchScore(points: Match["points"]) {
  return points.reduce<Score>(([a, b], point) => [a + Number(point === 0), b + Number(point === 1)], [0, 0]);
}
