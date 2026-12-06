import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { battleBalance, battleInbox, eligibleBattlePlayers } from "@/lib/battle-storage";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { battleInviteHours, battleStakes, xpPerGame } from "@/lib/points-battles";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Points Battles are unavailable.", 503);
  try {
    const { key, signedIn } = await sessionPlayer(db, request);
    if (!key || !signedIn) return fail("Log in to see your battle invitations.", 403);
    const profile = await db.prepare(`SELECT p.id, ${battleBalance("p.id")} AS balance,
      ${xpPerGame} * (SELECT count(*) FROM philsa_completed_game_xp xp WHERE xp.player_id = p.id) AS xp
      FROM philsa_guest_profiles p WHERE p.player_key = ?`)
      .bind(key).first<{ id: string; balance: number; xp: number }>();
    if (!profile) return fail("Create a profile before joining a Points Battle.", 403);
    return Response.json({ balance: profile.balance, xp: profile.xp, invitations: await battleInbox(db, profile.id) }, { headers });
  } catch (error) {
    console.error("Could not load Points Battles", error);
    return fail("Battle invitations couldn’t be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Points Battles are unavailable.", 503);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const { id, action } = body ?? {};
  try {
    const { key, signedIn } = await sessionPlayer(db, request);
    if (!key || !signedIn) return fail("Log in with an active account to join a Points Battle.", 403);
    const profile = await db.prepare("SELECT id FROM philsa_guest_profiles WHERE player_key = ?").bind(key).first<{ id: string }>();
    if (!profile) return fail("Create a profile before joining a Points Battle.", 403);
    const playerId = profile.id;
    const now = new Date();
    const nowIso = now.toISOString();
    if (action === "offer") {
      const { sessionId, lineup, stake } = body!;
      if (typeof sessionId !== "string" || !uuidPattern.test(sessionId) || !Array.isArray(lineup) || lineup.length !== 4 ||
        lineup[0] !== playerId || new Set(lineup).size !== 4 || lineup.some((player) => typeof player !== "string" || !uuidPattern.test(player)) ||
        !battleStakes.some((option) => option === stake)) return fail("Choose four different players and a supported stake.", 400);
      const battleId = crypto.randomUUID();
      const expiresAt = new Date(now.getTime() + battleInviteHours * 3600000).toISOString();
      const encodedLineup = JSON.stringify(lineup);
      const [created] = await db.batch([
        db.prepare(`INSERT INTO philsa_points_battles (id, session_id, created_by, stake, status, created_at, expires_at)
          SELECT ?, s.id, p.id, ?, 'offered', ?, ? FROM play_sessions s JOIN philsa_guest_profiles p ON p.id = ?
          WHERE s.id = ? AND s.ended_at IS NULL AND ${battleBalance("p.id")} >= ?
          AND 4 = (SELECT count(*) FROM (${eligibleBattlePlayers}) AS eligible WHERE eligible.id IN (SELECT value FROM json_each(?)))
          AND NOT EXISTS (SELECT 1 FROM philsa_points_battles b WHERE b.session_id = s.id AND b.created_by = p.id AND b.status = 'offered' AND b.expires_at > ?)
          RETURNING id`).bind(battleId, stake as number, nowIso, expiresAt, playerId, sessionId, stake as number, sessionId, encodedLineup, nowIso),
        db.prepare(`INSERT INTO philsa_battle_players (battle_id, player_id, slot, accepted_at)
          SELECT ?, pick.value, CAST(pick.key AS INTEGER), CASE WHEN pick.value = ? THEN ? END FROM json_each(?) pick
          WHERE EXISTS (SELECT 1 FROM philsa_points_battles WHERE id = ?)`)
          .bind(battleId, playerId, nowIso, encodedLineup, battleId),
      ]);
      return created.results.length ? Response.json({ id: battleId }, { status: 201, headers })
        : fail("Check your available points, the roster, and any invitation you already sent for this Open Play.", 409);
    }
    if (typeof id !== "string" || !uuidPattern.test(id) || (action !== "accept" && action !== "decline" && action !== "cancel")) {
      return fail("Choose an invitation and a response.", 400);
    }
    if (action === "accept") {
      const accepted = await db.prepare(`UPDATE philsa_battle_players AS bp SET accepted_at = coalesce(accepted_at, ?)
        WHERE bp.battle_id = ? AND bp.player_id = ? AND EXISTS (
          SELECT 1 FROM philsa_points_battles b JOIN play_sessions s ON s.id = b.session_id
          WHERE b.id = bp.battle_id AND b.status = 'offered' AND b.expires_at > ? AND s.ended_at IS NULL
            AND (bp.accepted_at IS NOT NULL OR ${battleBalance("bp.player_id")} >= b.stake)
        ) RETURNING battle_id`).bind(nowIso, id, playerId, nowIso).first();
      return accepted ? Response.json({ saved: true }, { headers }) : fail("This invite is unavailable or you don’t have enough points.", 409);
    }
    const closed = await db.prepare(`UPDATE philsa_points_battles AS b SET status = ?
      WHERE b.id = ? AND b.status = 'offered' AND b.expires_at > ? AND EXISTS (
        SELECT 1 FROM philsa_battle_players bp WHERE bp.battle_id = b.id AND bp.player_id = ?
        AND (bp.accepted_at IS NOT NULL) = ?
      ) RETURNING id`).bind(action === "cancel" ? "cancelled" : "declined", id, nowIso, playerId, Number(action === "cancel")).first();
    return closed ? Response.json({ saved: true }, { headers }) : fail("This invite is no longer adjustable.", 409);
  } catch (error) {
    console.error("Could not update Points Battle", error);
    return fail("The Points Battle couldn’t be updated.", 503);
  }
}
