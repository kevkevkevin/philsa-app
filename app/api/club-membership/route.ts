import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { isAppJson, uuidPattern } from "@/lib/guest";
import type { ClubJoinPolicy, ClubJoinRequest } from "@/lib/players";
import { playerPhotoColumn } from "@/lib/player-photo";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const pageSize = 24;
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const manager = `(c.created_by = ? OR c.chairman_id = (SELECT id FROM philsa_guest_profiles WHERE player_key = ?))`;
const allowedPlayer = `NOT EXISTS (SELECT 1 FROM philsa_accounts a WHERE a.player_key = p.player_key AND a.moderation_status = 'banned')`;
const managerError = "Only the club creator or chairman can manage join requests.";

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Club membership is unavailable.", 503);
  const params = new URL(request.url).searchParams;
  const id = params.get("club");
  const offset = Number(params.get("offset") ?? "0");
  if (!id || !uuidPattern.test(id)) return fail("Club could not be found.", 404);
  if (!Number.isSafeInteger(offset) || offset < 0) return fail("Invalid requests page.", 400);
  try {
    const { key } = await sessionPlayer(db, request);
    if (!key) return fail(managerError, 403);
    const club = await db.prepare(`SELECT c.join_policy AS policy FROM philsa_guest_clubs c WHERE c.id = ? AND ${manager}`)
      .bind(id, key, key).first<{ policy: ClubJoinPolicy }>();
    if (!club) return fail(managerError, 403);
    const { results } = await db.prepare(`SELECT p.id, p.display_name, p.username, p.avatar, ${playerPhotoColumn("p.id")} AS photoUrl, p.club_requested_at AS requestedAt
      FROM philsa_guest_profiles p WHERE p.requested_club_id = ? AND p.club_request_status = 'pending' AND ${allowedPlayer}
      AND EXISTS (SELECT 1 FROM philsa_guest_clubs c WHERE c.id = p.requested_club_id AND ${manager})
      ORDER BY p.club_requested_at, p.id LIMIT ? OFFSET ?`)
      .bind(id, key, key, pageSize + 1, offset).all<ClubJoinRequest>();
    return Response.json({ policy: club.policy, requests: results.slice(0, pageSize), nextOffset: results.length > pageSize ? offset + pageSize : null }, { headers });
  } catch (error) {
    console.error("Could not load club join requests", error);
    return fail("Club join requests couldn’t be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Club membership is unavailable.", 503);
  const id = new URL(request.url).searchParams.get("club");
  if (!id || !uuidPattern.test(id)) return fail("Club could not be found.", 404);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    const { key } = await sessionPlayer(db, request);
    if (!key) return fail("Log in with an active account to change club membership.", 403);
    if (body?.action === "cancel") {
      const changed = await db.prepare(`UPDATE philsa_guest_profiles SET requested_club_id = NULL, club_request_status = NULL, club_requested_at = NULL
        WHERE player_key = ? AND requested_club_id = ? RETURNING id`).bind(key, id).first();
      return changed ? Response.json({ saved: true }, { headers }) : fail("This club request has already changed.", 409);
    }
    const club = await db.prepare(`SELECT c.moderation_status AS status FROM philsa_guest_clubs c WHERE c.id = ? AND ${manager}`)
      .bind(id, key, key).first<{ status: string }>();
    if (!club) return fail(managerError, 403);
    if (body?.action === "policy") {
      const { policy } = body;
      if (policy !== "open" && policy !== "approval") return fail("Choose how players join this club.", 400);
      const changed = await db.prepare(`UPDATE philsa_guest_clubs AS c SET join_policy = ? WHERE c.id = ? AND ${manager} RETURNING id`)
        .bind(policy, id, key, key).first();
      return changed ? Response.json({ saved: true }, { headers }) : fail(managerError, 403);
    }
    if (body?.action !== "review" || typeof body.playerId !== "string" || !uuidPattern.test(body.playerId) ||
      typeof body.requestedAt !== "string" || body.requestedAt.length > 40 || (body.decision !== "approve" && body.decision !== "decline")) {
      return fail("Choose a pending request and a decision.", 400);
    }
    if (club.status !== "approved") return fail("Join requests can be reviewed when the club is listed.", 409);
    const approving = Number(body.decision === "approve");
    const changed = await db.prepare(`UPDATE philsa_guest_profiles AS p SET
        club_id = CASE WHEN ? THEN requested_club_id ELSE club_id END,
        requested_club_id = CASE WHEN ? THEN NULL ELSE requested_club_id END,
        club_request_status = CASE WHEN ? THEN NULL ELSE 'declined' END,
        club_requested_at = CASE WHEN ? THEN NULL ELSE club_requested_at END
      WHERE p.id = ? AND p.requested_club_id = ? AND p.club_request_status = 'pending' AND p.club_requested_at = ? AND ${allowedPlayer}
        AND EXISTS (SELECT 1 FROM philsa_guest_clubs c WHERE c.id = p.requested_club_id AND c.moderation_status = 'approved' AND ${manager})
      RETURNING id`).bind(approving, approving, approving, approving, body.playerId, id, body.requestedAt, key, key).first();
    return changed ? Response.json({ saved: true }, { headers }) : fail("This join request or your club access has changed.", 409);
  } catch (error) {
    console.error("Could not change club membership", error);
    return fail("The club membership change couldn’t be saved.", 503);
  }
}
