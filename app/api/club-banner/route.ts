import { sessionPlayer } from "@/lib/account";
import { getBannerStorage, getDatabase } from "@/db/runtime";
import { bannerMimeTypes, bannerUploadLimit, clubBannerUrl } from "@/lib/club-banners";
import { isAppOrigin, uuidPattern } from "@/lib/guest";

export const dynamic = "force-dynamic";
const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
type BannerType = (typeof bannerMimeTypes)[number];
const extensions: Record<BannerType, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

function imageSignature(bytes: Uint8Array, type: BannerType) {
  if (bytes.length < 16) return false;
  if (type === "image/jpeg") return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (type === "image/png") return [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  const decoder = new TextDecoder();
  return decoder.decode(bytes.slice(0, 4)) === "RIFF" && decoder.decode(bytes.slice(8, 12)) === "WEBP";
}

async function readImage(request: Request) {
  if (!request.body || Number(request.headers.get("Content-Length")) > bannerUploadLimit) return null;
  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let length = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > bannerUploadLimit) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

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
    if (!key || !await DB.prepare("SELECT 1 FROM philsa_guest_clubs WHERE id = ? AND created_by = ?").bind(id, key).first()) {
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
  const type = request.headers.get("Content-Type") as BannerType;
  if (!bannerMimeTypes.includes(type)) return fail("Choose a JPEG, PNG, or WebP image.", 415);
  try {
    const { key: owner } = await sessionPlayer(DB, request);
    if (!owner) return fail("Only the club owner can upload its banner.", 403);
    const row = await DB.prepare("SELECT banner_key FROM philsa_guest_clubs WHERE id = ? AND created_by = ?")
      .bind(id, owner).first<{ banner_key: string | null }>();
    if (!row) return fail("Only the club owner can upload its banner.", 403);
    const bytes = await readImage(request);
    if (!bytes) return fail("Choose an image smaller than 4 MB.", 413);
    if (!imageSignature(bytes, type)) return fail("This file doesn’t match the selected image format.", 415);
    const key = `club-banners/${id}/${crypto.randomUUID()}.${extensions[type]}`;
    await BUCKET.put(key, bytes.buffer, type);
    let saved;
    try {
      saved = await DB.prepare("UPDATE philsa_guest_clubs SET banner_key = ? WHERE id = ? AND created_by = ? AND banner_key IS ? RETURNING id")
        .bind(key, id, owner, row.banner_key).first();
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
