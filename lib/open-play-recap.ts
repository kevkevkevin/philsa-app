import type { achievementCollection } from "./achievements";
import type { Score } from "./side-out";

export type RecapGame = {
  id: string;
  court: string;
  completedAt: string;
  score: Score;
  opponentNames: string[];
  partnerName?: string;
};

export type OpenPlayRecap = {
  title: string;
  venue: string;
  startsAt: string;
  playerName: string;
  games: RecapGame[];
  wins: number;
  matchXp: number;
  challengeXp: number;
  badge: ReturnType<typeof achievementCollection>[number] | null;
  hasProfile: boolean;
};
