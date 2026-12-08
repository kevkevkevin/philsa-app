import { getBannerStorage, getDatabase } from "@/db/runtime";
import { readWinnerPhotoTarget, winnerPhotoField, winnerPhotoKey, winnerPhotoVersionPattern } from "@/lib/tournament-photos";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const target = readWinnerPhotoTarget(request);
  if (!target?.version || !winnerPhotoVersionPattern.test(target.version)) return new Response(null, { status: 404, headers });
  const { id, teamId, version } = target;
  const db = getDatabase();
  const storage = getBannerStorage();
  if (!db || !storage) return new Response(null, { status: 503, headers });
  try {
    const published = await db.prepare(`SELECT 1 FROM philsa_tournaments WHERE id = ? AND status = 'completed'
      AND json_extract(details, ?) = ?`).bind(id, winnerPhotoField(teamId), version).first();
    if (!published) return new Response(null, { status: 404, headers });
    const photo = await storage.get(winnerPhotoKey(id, teamId, version));
    if (!photo) return new Response(null, { status: 404, headers });
    return new Response(photo.body, { headers: { ...headers, "Content-Type": photo.contentType, "X-Content-Type-Options": "nosniff", ETag: photo.etag } });
  } catch (error) {
    console.error("Could not load a tournament winner photo", error);
    return new Response(null, { status: 503, headers });
  }
}
