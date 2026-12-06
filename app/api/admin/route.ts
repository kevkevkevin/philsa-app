import { getBannerStorage, getDatabase } from "@/db/runtime";
import { adminIdentity } from "@/lib/admin-auth";
import { courtIdPattern, listCourts, readCourt } from "@/lib/court-directory";
import { isAppJson, uuidPattern } from "@/lib/guest";
import type { AdminClub, AdminPlayer } from "@/lib/moderation";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const pageSize = 24;

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Administration is unavailable.", 503);
  const params = new URL(request.url).searchParams;
  const section = params.get("section") ?? "players";
  try {
    const admin = await adminIdentity(db, request);
    if (section === "access") return Response.json({ allowed: Boolean(admin) }, { headers });
    if (!admin) return fail("Sign in with an authorized PHILSA administrator account.", 403);
    if (section === "courts") return Response.json({ courts: await listCourts(db, true) }, { headers });
    const query = (params.get("q") ?? "").trim().toLowerCase();
    const offset = Number(params.get("offset") ?? "0");
    if (query.length > 254 || !Number.isSafeInteger(offset) || offset < 0) return fail("Invalid search page.", 400);
    if (section === "players") {
      const { results } = await db.prepare(`SELECT a.auth_subject AS id, a.email, p.display_name AS displayName, p.username,
        CASE WHEN a.moderation_status = 'banned' THEN 'banned' ELSE 'approved' END AS status, a.auth_subject = ? AS self
        FROM philsa_accounts a LEFT JOIN philsa_guest_profiles p ON p.player_key = a.player_key
        WHERE a.deleted_at IS NULL
          AND instr(lower(coalesce(a.email, '') || ' ' || coalesce(p.display_name, '') || ' ' || coalesce(p.username, '') || ' ' || a.auth_subject), ?) > 0
        ORDER BY a.created_at DESC, a.auth_subject LIMIT ? OFFSET ?`)
        .bind(admin, query, pageSize + 1, offset).all<AdminPlayer>();
      return Response.json({ players: results.slice(0, pageSize).map((p) => ({ ...p, self: Boolean(p.self) })), more: results.length > pageSize }, { headers });
    }
    if (section === "clubs") {
      const { results } = await db.prepare(`SELECT c.id, c.name, c.city, c.description, c.website, p.display_name AS owner, c.moderation_status AS status
        FROM philsa_guest_clubs c LEFT JOIN philsa_guest_profiles p ON p.player_key = c.created_by
        WHERE instr(lower(c.name || ' ' || c.city || ' ' || coalesce(p.display_name, '')), ?) > 0
        ORDER BY c.moderation_status <> 'pending', c.name COLLATE NOCASE, c.id LIMIT ? OFFSET ?`)
        .bind(query, pageSize + 1, offset).all<AdminClub>();
      return Response.json({ clubs: results.slice(0, pageSize), more: results.length > pageSize }, { headers });
    }
    return fail("Choose an admin section.", 400);
  } catch (error) {
    console.error("Could not load PHILSA administration", error);
    return fail("Administration couldn’t be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Administration is unavailable.", 503);
  try {
    const admin = await adminIdentity(db, request);
    if (!admin) return fail("Sign in with an authorized PHILSA administrator account.", 403);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    const { action, id, status } = body ?? {};
    if (action === "moderate-player") {
      if (typeof id !== "string" || !uuidPattern.test(id) || (status !== "approved" && status !== "banned")) return fail("Choose a player and decision.", 400);
      if (admin === id) return fail("You can’t change the status of your own account.", 409);
      const changed = await db.prepare("UPDATE philsa_accounts SET moderation_status = ? WHERE auth_subject = ? AND deleted_at IS NULL RETURNING auth_subject")
        .bind(status, id).first();
      return changed ? Response.json({ saved: true }, { headers }) : fail("Player could not be found.", 404);
    }
    if (action === "moderate-club") {
      if (typeof id !== "string" || !uuidPattern.test(id) || (status !== "approved" && status !== "rejected")) return fail("Choose a club and decision.", 400);
      const changed = await db.prepare("UPDATE philsa_guest_clubs SET moderation_status = ? WHERE id = ? RETURNING id").bind(status, id).first();
      return changed ? Response.json({ saved: true }, { headers }) : fail("Club could not be found.", 404);
    }
    if (action === "delete-player") {
      if (typeof id !== "string" || !uuidPattern.test(id)) return fail("Choose a player to delete.", 400);
      if (admin === id) return fail("You can’t delete your own account.", 409);
      const deleted = await db.prepare(`UPDATE philsa_accounts SET email = NULL, moderation_status = 'banned', deleted_at = ?
        WHERE auth_subject = ? AND deleted_at IS NULL RETURNING auth_subject`).bind(new Date().toISOString(), id).first();
      return deleted ? Response.json({ saved: true }, { headers }) : fail("Player could not be found.", 404);
    }
    if (action === "delete-club") {
      if (typeof id !== "string" || !uuidPattern.test(id)) return fail("Choose a club to delete.", 400);
      const club = await db.prepare("DELETE FROM philsa_guest_clubs WHERE id = ? RETURNING banner_key").bind(id).first<{ banner_key: string | null }>();
      if (!club) return fail("Club could not be found.", 404);
      if (club.banner_key) await getBannerStorage()?.delete(club.banner_key).catch((error) => console.error("Could not remove the deleted club’s banner", error));
      return Response.json({ saved: true }, { headers });
    }
    if (action === "save-court") {
      if (id !== undefined && (typeof id !== "string" || !courtIdPattern.test(id))) return fail("Invalid court.", 400);
      let details;
      try { details = JSON.stringify(readCourt(body?.court)); }
      catch (error) { return fail(error instanceof Error ? error.message : "Check the court details.", 400); }
      const courtId = id ?? crypto.randomUUID();
      const saved = id
        ? await db.prepare("UPDATE philsa_court_directory SET details = ? WHERE id = ? RETURNING id").bind(details, courtId).first()
        : await db.prepare("INSERT INTO philsa_court_directory (id, details) VALUES (?, ?) RETURNING id").bind(courtId, details).first();
      return saved ? Response.json({ id: courtId }, { status: id ? 200 : 201, headers }) : fail("Court could not be found.", 404);
    }
    if (action === "set-court-archived") {
      if (typeof id !== "string" || !courtIdPattern.test(id) || typeof body?.archived !== "boolean") return fail("Invalid court.", 400);
      const saved = await db.prepare("UPDATE philsa_court_directory SET archived_at = ? WHERE id = ? RETURNING id")
        .bind(body.archived ? new Date().toISOString() : null, id).first();
      return saved ? Response.json({ saved: true }, { headers }) : fail("Court could not be found.", 404);
    }
    return fail("Choose an admin action.", 400);
  } catch (error) {
    console.error("Could not update PHILSA administration", error);
    return fail("The admin change couldn’t be saved.", 503);
  }
}
