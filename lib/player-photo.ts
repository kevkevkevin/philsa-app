export const playerPhotoPath = "/api/player-photo";
export const playerPhotoSize = 256;
export const playerPhotoSourceLimit = 12 * 1024 * 1024;
export const playerPhotoUploadLimit = 128 * 1024;
export const playerPhotoSourceTypes = ["image/jpeg", "image/png", "image/webp"] as const;

export function playerPhotoUrl(id: string, revision: string) {
  return `${playerPhotoPath}?player=${id}&v=${revision}`;
}

export function playerPhotoColumn(profileId: string) {
  return `(SELECT '${playerPhotoPath}?player=' || photo.player_id || '&v=' || photo.revision
    FROM philsa_player_photos photo WHERE photo.player_id = ${profileId})`;
}
