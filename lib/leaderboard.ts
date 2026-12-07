import type { PlayerAvatar, PlayerSkill } from "./players";
import type { WeeklyPlay } from "./challenges";
import type { AchievementProgress } from "./achievements";

export const startingPoints = 200;
export const pointsPerGame = 10;
export const pointsPerOpenPlay = 5;

export const divisions = {
  beginner: { label: "Beginner", min: 1, max: 2 },
  intermediate: { label: "Intermediate", min: 3, max: 3 },
  advanced: { label: "Advanced", min: 4, max: 5 },
} as const;

export type Division = keyof typeof divisions;

export function divisionFor(skill: PlayerSkill): Division {
  return skill < 3 ? "beginner" : skill === 3 ? "intermediate" : "advanced";
}

export type RankedPlayer = {
  id: string;
  name: string;
  avatar: PlayerAvatar;
  photoUrl?: string | null;
  skill: PlayerSkill;
  wins: number;
  losses: number;
  openPlayPoints: number;
  points: number;
};

export type PersonalRank = RankedPlayer & { battlePoints: number; xp: number };
export type PersonalProgress = { me: PersonalRank | null; weekly: WeeklyPlay | null; achievements: AchievementProgress | null };

export type LeaderboardPage = {
  players: (RankedPlayer & { rank: number })[];
  me: PersonalRank | null;
  hasMore: boolean;
};
