import { getBannerStorage, getDatabase } from "@/db/runtime";
import { adminIdentity } from "@/lib/admin-auth";
import { isAppOrigin } from "@/lib/guest";
import { imageExtensions, imageMimeTypes, imageUploadLimit, matchesImageType, readImage, type ImageMimeType } from "@/lib/image-upload";
import { readWinnerPhotoTarget, winnerPhotoField, winnerPhotoKey } from "@/lib/tournament-photos";
import { readTournament } from "@/lib/tournament-storage";
import { tournamentWinners } from "@/lib/tournaments";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

export async function POST(request: Request) {
  if (!isAppOrigin(request)) return fail("Invalid request.", 403);
  const target = readWinnerPhotoTarget(request);
  if (!target) return fail("Choose a valid tournament and winning pair.", 404);
  const db = getDatabase();
  if (!db) return fail("Tournament photos are unavailable.", 503);

  try {
    if (!await adminIdentity(db, request)) return fail("Only PHILSA admins can upload a winner photo.", 403);
    const { id, teamId } = target;
    const tournament = await readTournament(db, id, true);
    if (!tournament) return fail("Tournament not found.", 404);
    if (tournament.status !== "completed") return fail("Publish final results before uploading a winner photo.", 409);
    if (!tournamentWinners(tournament).some((team) => team.id === teamId)) return fail("Choose a winning pair to upload its photo.", 400);
    const storage = getBannerStorage();
    if (!storage) return fail("Tournament photo storage is unavailable.", 503);
    const type = request.headers.get("Content-Type") as ImageMimeType;
    if (!imageMimeTypes.includes(type)) return fail("Choose a JPEG, PNG, or WebP image.", 415);
    const bytes = await readImage(request, imageUploadLimit);
    if (!bytes) return fail("Choose an image up to 4 MB.", 413);
    if (!matchesImageType(bytes, type)) return fail("This file doesn’t match the selected image format.", 415);

    const photoVersion = `${crypto.randomUUID()}.${imageExtensions[type]}`;
    const key = winnerPhotoKey(id, teamId, photoVersion);
    const previous = tournament.winnerPhotos?.[teamId];
    const field = winnerPhotoField(teamId);
    await storage.put(key, bytes.buffer, type);
    let saved;
    try {
      saved = await db.prepare(`UPDATE philsa_tournaments SET details = json_set(details, ?, ?), version = version + 1
        WHERE id = ? AND status = 'completed' AND json_extract(details, ?) IS ? RETURNING version`)
        .bind(field, photoVersion, id, field, previous ?? null).first<{ version: number }>();
    } catch (error) {
      await storage.delete(key).catch(() => {});
      throw error;
    }
    if (!saved) {
      await storage.delete(key).catch(() => {});
      return fail("The winner photo changed. Refresh and try again.", 409);
    }
    if (previous) await storage.delete(winnerPhotoKey(id, teamId, previous)).catch(() => {});
    return Response.json({ photoVersion, version: saved.version }, { headers });
  } catch (error) {
    console.error("Tournament winner photo upload failed", error);
    return fail("The winner photo couldn’t be uploaded.", 503);
  }
}
