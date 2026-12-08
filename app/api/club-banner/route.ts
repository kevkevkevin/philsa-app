import { sessionPlayer } from "@/lib/account";
import { getBannerStorage, getDatabase } from "@/db/runtime";
import { clubBannerUrl } from "@/lib/club-banners";
import { isAppOrigin, uuidPattern } from "@/lib/guest";
import { imageExtensions, imageMimeTypes, imageUploadLimit, matchesImageType, readImage, type ImageMimeType } from "@/lib/image-upload";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
const bannerManager = "(created_by = ? OR chairman_id = (SELECT id FROM philsa_guest_profiles WHERE player_key = ?))";
const denied = "Only the club chairman or creator can upload its banner.";

export async function GET(request: Request) {
  const DB = getDatabase();
  const BUCKET = getBannerStorage();
  const id = new URL(request.url).searchParams.get("club");
  if (!id || !uuidPattern.test(id)) return new Response(null, { status: 404 });
  if (!DB || !BUCKET) return new Response(null, { status: 503 });
  const row = await DB.prepare("SELECT banner_key, moderation_status FROM philsa_guest_clubs WHERE id = ?")
    .bind(id).first<{ banner_key: string | null; moderation_status: string }>();
  if (!row?.banner_key) return new Response(null, { status: 404 });
  if (row.moderation_status !== "approved") {
    const { key } = await sessionPlayer(DB, request);
    if (!key || !await DB.prepare(`SELECT 1 FROM philsa_guest_clubs WHERE id = ? AND ${bannerManager}`).bind(id, key, key).first()) {
      return new Response(null, { status: 404, headers: { "Cache-Control": "no-store" } });
    }
  }
  const object = await BUCKET.get(row.banner_key);
  if (!object) return new Response(null, { status: 404 });
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff",
    "Content-Type": object.contentType, ETag: object.etag });
  return new Response(object.body, { headers });
}

export async function POST(request: Request) {
  if (!isAppOrigin(request)) return fail("Invalid request.", 403);
  const id = new URL(request.url).searchParams.get("club");
  if (!id || !uuidPattern.test(id)) return fail("Club could not be found.", 404);
  const DB = getDatabase();
  const BUCKET = getBannerStorage();
  if (!DB || !BUCKET) return fail("Banner storage is unavailable.", 503);
  const type = request.headers.get("Content-Type") as ImageMimeType;
  if (!imageMimeTypes.includes(type)) return fail("Choose a JPEG, PNG, or WebP image.", 415);
  try {
    const { key: manager } = await sessionPlayer(DB, request);
    if (!manager) return fail(denied, 403);
    const row = await DB.prepare(`SELECT banner_key FROM philsa_guest_clubs WHERE id = ? AND ${bannerManager}`)
      .bind(id, manager, manager).first<{ banner_key: string | null }>();
    if (!row) return fail(denied, 403);
    const bytes = await readImage(request, imageUploadLimit);
    if (!bytes) return fail("Choose an image up to 4 MB.", 413);
    if (!matchesImageType(bytes, type)) return fail("This file doesn’t match the selected image format.", 415);
    const key = `club-banners/${id}/${crypto.randomUUID()}.${imageExtensions[type]}`;
    await BUCKET.put(key, bytes.buffer, type);
    let saved;
    try {
      saved = await DB.prepare(`UPDATE philsa_guest_clubs SET banner_key = ? WHERE id = ? AND ${bannerManager} AND banner_key IS ? RETURNING id`)
        .bind(key, id, manager, manager, row.banner_key).first();
    } catch (error) {
      await BUCKET.delete(key).catch(() => {});
      throw error;
    }
    if (!saved) {
      await BUCKET.delete(key).catch(() => {});
      return fail("The banner changed. Reopen the club and try again.", 409);
    }
    if (row.banner_key) await BUCKET.delete(row.banner_key).catch(() => {});
    return Response.json({ bannerUrl: clubBannerUrl(id, key) });
  } catch (error) {
    console.error("Club banner upload failed", error);
    return fail("The banner couldn’t be uploaded.", 503);
  }
}
