import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { isAppOrigin, uuidPattern } from "@/lib/guest";
import { readImage } from "@/lib/image-upload";
import { playerPhotoSize, playerPhotoUploadLimit, playerPhotoUrl } from "@/lib/player-photo";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const activePlayer = `NOT EXISTS (SELECT 1 FROM philsa_accounts a WHERE a.player_key = p.player_key AND a.moderation_status = 'banned')`;
const ownProfile = `SELECT p.id FROM philsa_guest_profiles p WHERE p.id = ? AND p.player_key = ? AND ${activePlayer}`;

function isProfileJpeg(bytes: Uint8Array) {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false;
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  for (let offset = 2; offset + 9 <= bytes.length && bytes[offset] === 0xff;) {
    const marker = bytes[offset + 1];
    const length = data.getUint16(offset + 2);
    if (length < 2 || offset + length + 2 > bytes.length) return false;
    if (marker === 0xc0 || marker === 0xc2) {
      return length >= 8 && data.getUint16(offset + 5) === playerPhotoSize && data.getUint16(offset + 7) === playerPhotoSize;
    }
    if (marker === 0xda) return false;
    offset += length + 2;
  }
  return false;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("player");
  const revision = params.get("v");
  if (!id || !uuidPattern.test(id) || !revision || !uuidPattern.test(revision)) return new Response(null, { status: 404, headers });
  const db = getDatabase();
  if (!db) return new Response(null, { status: 503, headers });
  try {
    const photo = await db.prepare(`SELECT photo.jpeg FROM philsa_player_photos photo
      JOIN philsa_guest_profiles p ON p.id = photo.player_id WHERE p.id = ? AND photo.revision = ? AND ${activePlayer}`)
      .bind(id, revision).first<{ jpeg: string }>();
    if (!photo) return new Response(null, { status: 404, headers });
    const etag = `"${revision}"`;
    const imageHeaders = { "Cache-Control": "public, max-age=0, must-revalidate", "Content-Type": "image/jpeg",
      "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin", ETag: etag };
    if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: imageHeaders });
    const image = Uint8Array.from(atob(photo.jpeg), (character) => character.charCodeAt(0));
    return new Response(image, { headers: imageHeaders });
  } catch (error) {
    console.error("Could not load a player photo", error);
    return new Response(null, { status: 503, headers });
  }
}

async function changePhoto(request: Request, remove: boolean) {
  if (!isAppOrigin(request)) return fail("Invalid request.", 403);
  const id = new URL(request.url).searchParams.get("player");
  if (!id || !uuidPattern.test(id)) return fail("Player profile couldn’t be found.", 404);
  const db = getDatabase();
  if (!db) return fail("Profile photos are unavailable.", 503);
  try {
    const { key } = await sessionPlayer(db, request);
    if (!key || !await db.prepare(ownProfile).bind(id, key).first()) return fail("Open your own profile to change its photo.", 403);
    if (remove) {
      await db.prepare(`DELETE FROM philsa_player_photos WHERE player_id = (${ownProfile})`).bind(id, key).run();
      return Response.json({ photoUrl: null }, { headers });
    }
    if (request.headers.get("Content-Type") !== "image/jpeg") return fail("Choose a JPEG, PNG, or WebP image.", 415);
    const bytes = await readImage(request, playerPhotoUploadLimit);
    if (!bytes) return fail("Choose a smaller photo and try again.", 413);
    if (!isProfileJpeg(bytes)) return fail("This image couldn’t be read. Choose another photo.", 415);
    const jpeg = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(""));
    const revision = crypto.randomUUID();
    const saved = await db.prepare(`INSERT INTO philsa_player_photos (revision, jpeg, player_id)
      SELECT ?, ?, id FROM (${ownProfile}) WHERE 1
      ON CONFLICT(player_id) DO UPDATE SET revision = excluded.revision, jpeg = excluded.jpeg RETURNING player_id`)
      .bind(revision, jpeg, id, key).first();
    if (!saved) return fail("Open your own profile to change its photo.", 403);
    return Response.json({ photoUrl: playerPhotoUrl(id, revision) }, { headers });
  } catch (error) {
    console.error("Could not update a player photo", error);
    return fail("Your profile photo couldn’t be saved.", 503);
  }
}

export const POST = (request: Request) => changePhoto(request, false);
export const DELETE = (request: Request) => changePhoto(request, true);
