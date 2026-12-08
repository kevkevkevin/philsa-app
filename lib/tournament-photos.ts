import { uuidPattern } from "./guest";
import { maxTournamentPairs } from "./tournaments";

export const winnerPhotoVersionPattern = /^([0-9a-f-]{36})\.(jpg|png|webp)$/;

export function readWinnerPhotoTarget(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const team = params.get("team");
  const teamId = Number(team);
  if (id && uuidPattern.test(id) && team && /^\d+$/.test(team) && Number.isInteger(teamId) && teamId >= 1 && teamId <= maxTournamentPairs) {
    return { id, teamId, version: params.get("v") };
  }
}

export function tournamentWinnerPhotoUrl(id: string, teamId: number, version: string) {
  return `/api/tournaments/winner-photo?id=${id}&team=${teamId}&v=${version}`;
}

export function winnerPhotoKey(id: string, teamId: number, version: string) {
  return `tournament-winners/${id}/${teamId}/${version}`;
}

export const winnerPhotoField = (teamId: number) => `$.winnerPhotos."${teamId}"`;
