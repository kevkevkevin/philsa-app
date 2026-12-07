import type { PlayerAvatar, PlayerSkill } from "./players";
import type { Team } from "./side-out";

export const battleStakes = [5, 10, 20] as const;
export const battleInviteHours = 2;
export const xpPerGame = 10;
export const xpPerLevel = 100;

export type BattleStatus = "offered" | "live" | "settled" | "cancelled" | "declined" | "expired";
export type BattleCourt = { id: string; stake: number; status: "live" | "settled" | "cancelled"; winner?: Team };
export type BattlePlayer = { id: string; name: string; avatar?: PlayerAvatar; photoUrl?: string | null; username?: string; skill?: PlayerSkill; isYou?: boolean };
export type BattleInvite = { id: string; sessionId: string; title: string; stake: number; status: BattleStatus; creatorId: string;
  players: (BattlePlayer & { accepted: boolean; team: Team })[]; winner?: Team; expiresAt: string; court?: { index: number; name: string; venue: string } };
export type ReadyBattle = { id: string; stake: number; rosterIds: string[] };
export type BattleResponse = { id: string; action: "accept" | "decline" | "cancel" };
export type BattleOffer = { action: "offer"; sessionId: string; stake: number; lineup: [string, string, string, string] };

export function playerLevel(xp: number) { return Math.floor(xp / xpPerLevel) + 1; }
