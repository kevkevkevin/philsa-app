import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { foundingClub } from "@/lib/clubs";
import { isAppJson, uuidPattern } from "@/lib/guest";
import type { ClubMember, ClubRoster } from "@/lib/players";
import { playerPhotoColumn } from "@/lib/player-photo";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const pageSize = 24;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Club profiles are unavailable.", 503);
  const params = new URL(request.url).searchParams;
  const id = params.get("club");
  const offset = Number(params.get("offset") ?? "0");
  if (!id || !uuidPattern.test(id)) return fail("Club could not be found.", 404);
  if (!Number.isSafeInteger(offset) || offset < 0) return fail("Invalid members page.", 400);
  try {
    const { key } = await sessionPlayer(db, request);
    const members = `FROM philsa_guest_profiles p LEFT JOIN philsa_accounts a ON a.player_key = p.player_key
      WHERE p.club_id = ? AND coalesce(a.moderation_status, 'approved') <> 'banned'`;
    const [leadership, { results }, count] = await Promise.all([
      id === foundingClub.id ? null : db.prepare(`
        SELECT p.id, p.display_name, p.username, p.avatar, ${playerPhotoColumn("p.id")} AS photoUrl FROM philsa_guest_clubs c
        LEFT JOIN philsa_guest_profiles owner ON owner.player_key = c.created_by
        LEFT JOIN philsa_guest_profiles p ON p.id = coalesce(c.chairman_id, owner.id)
        WHERE c.id = ? AND (c.moderation_status = 'approved' OR c.created_by = ? OR p.player_key = ?)
      `).bind(id, key ?? "", key ?? "").first<ClubMember | { id: null }>(),
      db.prepare(`SELECT p.id, p.display_name, p.username, p.avatar, ${playerPhotoColumn("p.id")} AS photoUrl ${members}
        ORDER BY p.display_name COLLATE NOCASE, p.id LIMIT ? OFFSET ?`).bind(id, pageSize, offset).all<ClubMember>(),
      db.prepare(`SELECT count(*) AS total ${members}`).bind(id).first<{ total: number }>(),
    ]);
    if (id !== foundingClub.id && !leadership) return fail("Club could not be found.", 404);
    const total = count?.total ?? 0;
    return Response.json({ chairman: leadership?.id ? leadership : null, members: results, memberCount: total,
      nextOffset: offset + results.length < total && results.length ? offset + results.length : null } satisfies ClubRoster, { headers });
  } catch (error) {
    console.error("Could not load the club roster", error);
    return fail("The club roster couldn’t be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Club profiles are unavailable.", 503);
  const id = new URL(request.url).searchParams.get("club");
  if (!id || !uuidPattern.test(id)) return fail("Club could not be found.", 404);
  const body = await request.json().catch(() => null) as { chairmanId?: unknown } | null;
  const chairmanId = body?.chairmanId;
  if (chairmanId !== null && (typeof chairmanId !== "string" || !uuidPattern.test(chairmanId))) return fail("Choose a club member.", 400);
  try {
    const { key } = await sessionPlayer(db, request);
    if (!key || !await db.prepare("SELECT 1 FROM philsa_guest_clubs WHERE id = ? AND created_by = ?").bind(id, key).first()) {
      return fail("Only the club owner can update the chairman.", 403);
    }
    const changed = await db.prepare(`
      UPDATE philsa_guest_clubs SET chairman_id = ? WHERE id = ? AND created_by = ?
      AND (? IS NULL OR EXISTS (SELECT 1 FROM philsa_guest_profiles WHERE id = ? AND (club_id = ? OR player_key = ?)))
      RETURNING id
    `).bind(chairmanId, id, key, chairmanId, chairmanId, id, key).first();
    return changed ? Response.json({ saved: true }, { headers }) : fail("Choose a current club member.", 409);
  } catch (error) {
    console.error("Could not update the club chairman", error);
    return fail("The chairman couldn’t be updated.", 503);
  }
}
