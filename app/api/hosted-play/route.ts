import { sessionPlayer } from "@/lib/account";
import { getDatabase } from "@/db/runtime";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { rosterIdPattern, type HostedCourt } from "@/lib/hosted-play";
import { courtMatchesQuery, displayMatch, gameRoster, hostedPlay, registeredPlayers, type HostedRow, type MatchRow } from "@/lib/hosted-storage";
import { matchStatus } from "@/lib/live-matches";
import { readyBattles } from "@/lib/battle-storage";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const selectPlay = `SELECT s.id, s.title, s.venue, s.starts_at, s.ended_at, s.court, s.courts_json, s.capacity,
  (SELECT player FROM play_session_scorers WHERE session_id = s.id) AS scorer,
  (SELECT count(*) FROM play_registrations r WHERE r.session_id = s.id) AS player_count FROM play_sessions s`;

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Hosted open play is unavailable.", 503);
  const { key: owner } = await sessionPlayer(db, request);
  const { searchParams } = new URL(request.url);
  const id = searchParams.get("session");
  if (!owner) return id ? fail("Only the host can view this roster.", 403) : Response.json({ sessions: [] }, { headers });
  if (id && !uuidPattern.test(id)) return fail("Open play could not be found.", 404);
  try {
    if (!id) {
      const now = new Date().toISOString();
      const { results } = await db.prepare(`${selectPlay} WHERE s.owner = ?
        ORDER BY s.ended_at IS NOT NULL, s.starts_at >= ? DESC, CASE WHEN s.starts_at >= ? THEN s.starts_at END, s.starts_at DESC LIMIT 100`)
        .bind(owner, now, now).all<HostedRow>();
      return Response.json({ sessions: results.map(hostedPlay) }, { headers });
    }
    const row = await db.prepare(`${selectPlay} WHERE s.owner = ? AND s.id = ?`).bind(owner, id).first<HostedRow>();
    if (!row) return fail("Only the host can view this roster.", 403);
    const session = hostedPlay(row);
    const [roster, data] = await Promise.all([
      registeredPlayers(db, id),
      db.batch([
        db.prepare(`${courtMatchesQuery} WHERE m.session_id = ?`).bind(id),
        db.prepare("SELECT id, roster_ids, players FROM play_session_games WHERE session_id = ?").bind(id),
      ]),
    ]);
    const active = new Map((data[0].results as MatchRow[]).map((row) => [row.court_index, row]));
    const history = data[1].results as { id: string; roster_ids: string | null; players: string }[];
    const finishedIds = new Set(history.map((game) => game.id));
    const playersById = new Map(roster.map((player) => [player.id, player]));
    function count(ids: (string | null)[], live: boolean) {
      for (const id of new Set(ids)) {
        const player = id ? playersById.get(id) : undefined;
        if (!player) continue;
        if (live) player.playing = true;
        else player.games++;
      }
    }
    for (const game of history) count(gameRoster(game.roster_ids, JSON.parse(game.players), roster), false);
    const courts = session.courts.map((name, index): HostedCourt => {
      const row = active.get(index);
      if (!row) return { index, name, version: 0, status: "Ready" };
      const match = displayMatch(row);
      const status = matchStatus(match);
      const ids = gameRoster(row.roster_ids, match.setup.players, roster);
      if (status === "Live") count(ids, true);
      if (status === "Final" && !finishedIds.has(match.id)) {
        count(ids, false);
        finishedIds.add(match.id);
      }
      return { index, name, version: match.version, status, match, score: match.state.score };
    });
    return Response.json({
      session, courts, games: finishedIds.size,
      battles: session.endedAt ? [] : await readyBattles(db, id, roster),
      scorerId: roster.find(({ key }) => key === row.scorer)?.id ?? null,
      roster: roster.map(({ key, profileId: _profileId, ...player }) => ({ ...player, host: key === owner })),
    }, { headers });
  } catch (error) {
    console.error("Could not load hosted open play", error);
    return fail("Hosted open play couldn’t be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Hosted open play is unavailable.", 503);
  const body = await request.json().catch(() => null) as { action?: string; sessionId?: string; playerId?: string | null; checkedIn?: boolean } | null;
  if (!body || typeof body.sessionId !== "string" || !uuidPattern.test(body.sessionId)) return fail("Invalid request.", 400);
  if (body.action !== undefined && body.action !== "assign-scorer") return fail("Invalid roster action.", 400);
  const assigning = body.action === "assign-scorer";
  const { sessionId, playerId, checkedIn } = body;
  const clearing = assigning && playerId === null;
  if ((!clearing && (typeof playerId !== "string" || !rosterIdPattern.test(playerId))) || (!assigning && typeof checkedIn !== "boolean")) {
    return fail(assigning ? "Choose a registered player to score." : "Invalid check-in.", 400);
  }
  try {
    const { key: owner } = await sessionPlayer(db, request);
    if (!owner) return fail("Only the host can manage this roster.", 403);
    const session = await db.prepare("SELECT ended_at FROM play_sessions WHERE id = ? AND owner = ?")
      .bind(sessionId, owner).first<{ ended_at: string | null }>();
    if (!session) {
      return fail("Only the host can manage this roster.", 403);
    }
    if (session.ended_at) return fail("This open play has ended.", 409);
    if (clearing) {
      await db.prepare(`DELETE FROM play_session_scorers WHERE session_id = ? AND EXISTS (
        SELECT 1 FROM play_sessions WHERE id = ? AND owner = ? AND ended_at IS NULL
      )`).bind(sessionId, sessionId, owner).run();
      return Response.json({ scorerId: null }, { headers });
    }
    const player = (await registeredPlayers(db, sessionId)).find((entry) => entry.id === playerId);
    if (!player) return fail("This player has left the roster.", 404);
    if (assigning) {
      if (player.key === owner) return fail("The host already has scoring access.", 400);
      if (!player.eligible) return fail("Choose an approved player to score.", 409);
      const scorer = await db.prepare(`
        INSERT INTO play_session_scorers (session_id, player)
        SELECT s.id, r.player FROM play_sessions s JOIN play_registrations r ON r.session_id = s.id
        WHERE s.id = ? AND s.owner = ? AND s.ended_at IS NULL AND r.player = ?
        ON CONFLICT(session_id) DO UPDATE SET player = excluded.player RETURNING player
      `).bind(sessionId, owner, player.key).first();
      return scorer ? Response.json({ scorerId: player.id }, { headers }) : fail("This session or roster changed. Try again.", 409);
    }
    if (checkedIn && !player.eligible) return fail("This player is unavailable.", 409);
    const changed = await db.prepare(`
      UPDATE play_registrations SET checked_in_at = ? WHERE session_id = ? AND player = ?
      AND EXISTS (SELECT 1 FROM play_sessions WHERE id = ? AND owner = ? AND ended_at IS NULL)
      AND (? = 1 OR NOT EXISTS (
        SELECT 1 FROM play_court_matches m, json_each(coalesce(m.roster_ids, '[]')) r
        WHERE m.session_id = ? AND m.ended = 0 AND m.completed = 0 AND r.value = ?
      )) RETURNING checked_in_at
    `).bind(checkedIn ? new Date().toISOString() : null, sessionId, player.key, sessionId, owner, Number(checkedIn), sessionId, player.id).first();
    return changed ? Response.json({ checkedIn }, { headers }) : fail("The player is on court or has left the roster.", 409);
  } catch (error) {
    console.error("Could not update hosted open play", error);
    return fail(assigning ? "Scoring access couldn’t be updated." : "Check-in couldn’t be updated.", 503);
  }
}
