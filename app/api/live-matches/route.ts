import { sessionPlayer } from "@/lib/account";
import { getDatabase } from "@/db/runtime";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { courtIndexValid, liveWindow, matchStatus, type LiveMatch } from "@/lib/live-matches";
import { rosterIdPattern } from "@/lib/hosted-play";
import { courtMatchesQuery, courtNames, displayMatch, registeredPlayers, type MatchRow } from "@/lib/hosted-storage";
import { gameWinner, readScoreEntry, readSetup, scoreGame, type DoublesSetup, type ScoreEvent } from "@/lib/side-out";

export const dynamic = "force-dynamic";

type SessionRow = { owner: string; courts_json: string; court: string; ended_at: string | null; scorer: number };

const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const scorerForSession = `EXISTS (
  SELECT 1 FROM play_session_scorers sc JOIN play_registrations r ON r.session_id = sc.session_id AND r.player = sc.player
  WHERE sc.session_id = s.id AND sc.player = ?
)`;

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Live scoring is unavailable.", 503);
  const sessionId = new URL(request.url).searchParams.get("session");
  if (sessionId && !uuidPattern.test(sessionId)) return fail("Open play could not be found.", 404);
  try {
    const [{ results }, { key }] = await Promise.all([db.prepare(`
      ${courtMatchesQuery} WHERE m.updated_at >= ? OR m.session_id = ?
      ORDER BY m.session_id = ? DESC, m.updated_at DESC LIMIT 600
    `).bind(new Date(Date.now() - liveWindow).toISOString(), sessionId ?? "", sessionId ?? "").all<MatchRow>(), sessionPlayer(db, request)]);
    const scoring = key ? await db.prepare(`SELECT sc.session_id AS id FROM play_session_scorers sc
      JOIN play_registrations r ON r.session_id = sc.session_id AND r.player = sc.player
      JOIN play_sessions s ON s.id = sc.session_id WHERE sc.player = ? AND s.ended_at IS NULL
    `).bind(key).all<{ id: string }>() : null;
    return Response.json({ matches: results.map((row) => displayMatch(row)), scoringSessions: scoring?.results.map(({ id }) => id) ?? [] }, { headers });
  } catch (error) {
    console.error("Failed to load live scores", error);
    return fail("Live scores could not be loaded.", 503);
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Live scoring is unavailable.", 503);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || typeof body.sessionId !== "string" || !uuidPattern.test(body.sessionId) ||
      typeof body.id !== "string" || !uuidPattern.test(body.id) || !courtIndexValid(body.courtIndex) ||
      typeof body.version !== "number" || !Number.isSafeInteger(body.version) || body.version < 0) {
    return fail("Invalid match request.", 400);
  }
  const { action, sessionId, courtIndex, id, version } = body;
  const scoring = action === "rally" || action === "undo" || action === "set-score" || action === "settle-battle";
  if (!scoring && action !== "start" && action !== "end") return fail("Invalid match action.", 400);
  try {
    const { key } = await sessionPlayer(db, request);
    const denied = scoring ? "Only the host or assigned scorer can change the score." : "Only the host can start or end a match.";
    if (!key) return fail(denied, 403);
    const session = await db.prepare(`SELECT owner, courts_json, court, ended_at, ${scorerForSession} AS scorer
      FROM play_sessions s WHERE id = ?`).bind(key, sessionId).first<SessionRow>();
    if (!session) return fail("Open play could not be found.", 404);
    if (session.owner !== key && !(scoring && session.scorer)) return fail(denied, 403);
    if (session.ended_at) return fail("This open play has ended.", 409);
    if (courtIndex >= courtNames(session).length) return fail("This court is unavailable.", 404);

    const row = await db.prepare(`${courtMatchesQuery} WHERE m.session_id = ? AND m.court_index = ?`)
      .bind(sessionId, courtIndex).first<MatchRow>();
    const current = row ? displayMatch(row) : null;
    if (action === "start" && current?.id === id) return Response.json({ match: current }, { headers });
    if (version !== (current?.version ?? 0) || (action !== "start" && current?.id !== id)) {
      return fail("This court changed. Review the latest score and try again.", 409);
    }
    if (action === "settle-battle") {
      const winner = current ? gameWinner(current.state.score, current.setup.target) : null;
      if (!current?.battle || winner === null || current.ended) return fail("Enter a final score before confirming a Points Battle.", 409);
      if (current.battle.status === "settled") return Response.json({ match: current }, { headers });
      const saved = await db.prepare(`UPDATE philsa_points_battles AS b SET status = 'settled', winner = ?
        WHERE b.id = ? AND b.status = 'live' AND EXISTS (
          SELECT 1 FROM play_court_matches m JOIN play_sessions s ON s.id = m.session_id
          WHERE m.session_id = b.session_id AND m.id = b.match_id AND m.court_index = ? AND m.version = ?
            AND m.completed = 1 AND m.ended = 0 AND s.ended_at IS NULL AND (s.owner = ? OR ${scorerForSession})
        ) RETURNING id`).bind(winner, current.battle.id, courtIndex, version, key, key).first();
      if (!saved) return fail("The battle or final score changed. Review the latest score and try again.", 409);
      return Response.json({ match: { ...current, battle: { ...current.battle, status: "settled", winner } } }, { headers });
    }
    if (action !== "start" && current?.battle?.status === "settled") return fail("This Points Battle has been confirmed and paid out.", 409);

    let setup: DoublesSetup;
    let events: ScoreEvent[] = [];
    let ended = false;
    let rosterIds = row?.roster_ids ?? null;
    let rankedProfiles = row?.ranked_profiles ?? null;
    let playerAvatars = row?.player_avatars ?? null;
    let photoUrls = current?.photoUrls;
    let participantProfiles = row?.participant_profiles ?? row?.ranked_profiles ?? null;
    let battleId: string | null = null;
    let checkedInKeys: string[] = [];
    if (action === "start") {
      if (current && matchStatus(current) === "Live") return fail("End the current match before starting another.", 409);
      if (current?.battle?.status === "live") return fail("Confirm or refund the completed Points Battle before starting another match on this court.", 409);
      const ids = body.rosterIds;
      if (!Array.isArray(ids) || ids.length !== 4 || new Set(ids).size !== 4 ||
          ids.some((value) => typeof value !== "string" || !rosterIdPattern.test(value))) {
        return fail("Choose four different players from this open-play roster.", 400);
      }
      const roster = await registeredPlayers(db, sessionId);
      const participants = ids.map((rosterId) => roster.find((player) => player.id === rosterId)).filter((player) => player !== undefined);
      if (participants.length !== 4) return fail("Choose players who are still registered for this open play.", 409);
      if (participants.some((player) => !player.eligible)) return fail("Choose four approved players.", 409);
      if (participants.some((player) => !player.checkedIn)) return fail("Check in all four players before starting the match.", 409);
      const options = body.setup as Partial<DoublesSetup> | null | undefined;
      try { setup = readSetup({ players: participants.map((player) => player.label), target: options?.target, start: options?.start }); }
      catch (error) { return fail(error instanceof Error ? error.message : "Invalid match setup.", 400); }
      checkedInKeys = participants.map((player) => player.key);
      rosterIds = JSON.stringify(ids);
      participantProfiles = JSON.stringify(participants.map((player) => player.profileId));
      playerAvatars = JSON.stringify(participants.map((player) => player.avatar ?? null));
      photoUrls = participants.map((player) => player.photoUrl ?? null);
      rankedProfiles = setup.start.score.every((point) => point === 0) && participants.every((player) => player.profileId)
        ? participantProfiles : null;
      if (body.battleId !== undefined) {
        if (typeof body.battleId !== "string" || !uuidPattern.test(body.battleId) || !rankedProfiles) {
          return fail("A Points Battle needs a complete roster lineup and a 0–0 starting score.", 400);
        }
        battleId = body.battleId;
      }
    } else {
      if (!row || !current || current.ended) return fail("There is no active match on this court.", 409);
      setup = current.setup;
      events = JSON.parse(row.rallies) as ScoreEvent[];
      if (action === "rally") {
        if (body.winner !== 0 && body.winner !== 1) return fail("Select a team to record the rally.", 400);
        if (matchStatus(current) !== "Live") return fail("This match is complete.", 409);
        if (events.length >= 10000) return fail("This match has reached its score entry limit.", 409);
        events.push(body.winner);
      } else if (action === "set-score") {
        if (events.length >= 10000) return fail("This match has reached its score entry limit.", 409);
        try {
          const entry = readScoreEntry(body.entry, setup.target);
          const { score, server, turn } = current.state;
          if (score[0] === entry.score[0] && score[1] === entry.score[1] && server === entry.server && turn === entry.turn) {
            return Response.json({ match: current }, { headers });
          }
          events.push(entry);
        } catch (error) { return fail(error instanceof Error ? error.message : "Check the score.", 400); }
      } else if (action === "undo") {
        if (!events.length) return fail("There are no score changes to undo.", 409);
        events.pop();
      } else if (action === "end") ended = true;
    }

    const nextVersion = version + 1;
    const updatedAt = new Date().toISOString();
    const mutationId = crypto.randomUUID();
    const state = scoreGame(setup, events);
    const winner = gameWinner(state.score, setup.target);
    const completed = winner !== null;
    const reopening = Boolean(current && matchStatus(current) === "Final" && !completed && !ended);
    const changes = [db.prepare(`
      INSERT INTO play_court_matches (session_id, court_index, id, setup, rallies, version, updated_at, ended, completed, roster_ids, mutation_id,
        ranked_profiles, player_avatars, participant_profiles)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ? FROM play_sessions s WHERE s.id = ? AND s.ended_at IS NULL
      AND (s.owner = ? OR (? = 1 AND ${scorerForSession}))
      AND NOT EXISTS (SELECT 1 FROM philsa_points_battles b WHERE b.session_id = s.id AND b.match_id = ? AND b.status = 'settled')
      AND (? IS NULL OR EXISTS (SELECT 1 FROM philsa_points_battles b WHERE b.id = ? AND b.session_id = s.id AND b.status = 'offered'
        AND b.expires_at > ? AND 4 = (SELECT count(*) FROM philsa_battle_players bp, json_each(?) pick
          WHERE bp.battle_id = b.id AND bp.slot = CAST(pick.key AS INTEGER) AND bp.player_id = pick.value AND bp.accepted_at IS NOT NULL)))
      AND (? = 0 OR 4 = (
        SELECT count(*) FROM play_registrations r LEFT JOIN philsa_accounts a ON a.player_key = r.player
        WHERE r.session_id = ? AND r.checked_in_at IS NOT NULL AND r.player IN (SELECT value FROM json_each(?))
          AND coalesce(a.moderation_status, 'approved') <> 'banned'
      ))
      AND (? = 0 OR NOT EXISTS (
        SELECT 1 FROM play_court_matches m, json_each(coalesce(m.roster_ids, '[]')) busy, json_each(coalesce(?, '[]')) selected
        WHERE m.session_id = ? AND m.court_index <> ? AND m.ended = 0 AND m.completed = 0 AND busy.value = selected.value
      ))
      AND (? = 0 OR (
        NOT EXISTS (SELECT 1 FROM play_court_matches WHERE session_id = ? AND id = ? AND court_index <> ?)
        AND NOT EXISTS (SELECT 1 FROM play_session_games WHERE session_id = ? AND id = ?)
      ))
      ON CONFLICT(session_id, court_index) DO UPDATE SET
        id = excluded.id, setup = excluded.setup, rallies = excluded.rallies,
        version = excluded.version, updated_at = excluded.updated_at, ended = excluded.ended,
        completed = excluded.completed, roster_ids = excluded.roster_ids, mutation_id = excluded.mutation_id,
        ranked_profiles = excluded.ranked_profiles, player_avatars = excluded.player_avatars, participant_profiles = excluded.participant_profiles
      WHERE play_court_matches.version = ?
      RETURNING *
    `).bind(sessionId, courtIndex, id, JSON.stringify(setup), JSON.stringify(events),
      nextVersion, updatedAt, Number(ended), Number(completed), rosterIds, mutationId, rankedProfiles, playerAvatars, participantProfiles, sessionId, key, Number(scoring), key,
      id, battleId, battleId, updatedAt, participantProfiles,
      checkedInKeys.length, sessionId, JSON.stringify(checkedInKeys), Number(action === "start" || reopening), rosterIds, sessionId, courtIndex,
      Number(action === "start"), sessionId, id, courtIndex, sessionId, id, version)];
    const verifiedWrite = "EXISTS (SELECT 1 FROM play_court_matches WHERE session_id = ? AND court_index = ? AND mutation_id = ?)";
    if (battleId) changes.push(db.prepare(`UPDATE philsa_points_battles SET status = 'live', match_id = ?
      WHERE id = ? AND status = 'offered' AND ${verifiedWrite}`).bind(id, battleId, sessionId, courtIndex, mutationId));
    if (ended && current?.battle?.status === "live") changes.push(db.prepare(`UPDATE philsa_points_battles SET status = 'cancelled'
      WHERE id = ? AND status = 'live' AND ${verifiedWrite}`).bind(current.battle.id, sessionId, courtIndex, mutationId));
    function saveFinished(matchId: string, players: string[], ids: string | null, score: LiveMatch["state"]["score"], at: string) {
      return db!.prepare(`
        INSERT INTO play_session_games (session_id, id, court_index, roster_ids, players, score_a, score_b, completed_at)
        SELECT ?, ?, ?, ?, ?, ?, ?, ? WHERE ${verifiedWrite}
        ON CONFLICT(session_id, id) DO UPDATE SET roster_ids = excluded.roster_ids, players = excluded.players,
          score_a = excluded.score_a, score_b = excluded.score_b
      `).bind(sessionId, matchId, courtIndex, ids, JSON.stringify(players), score[0], score[1], at, sessionId, courtIndex, mutationId);
    }
    if (current && matchStatus(current) === "Final" && current.id !== id) {
      changes.push(saveFinished(current.id, current.setup.players, row?.roster_ids ?? null, current.state.score, current.updatedAt));
    }
    if (completed) changes.push(saveFinished(id, setup.players, rosterIds, state.score, updatedAt));
    if (completed && participantProfiles) {
      changes.push(db.prepare(`INSERT INTO philsa_completed_game_xp (session_id, match_id, player_id, completed_at)
        SELECT game.session_id, game.id, p.id, game.completed_at FROM play_session_games game, json_each(?) participant
        JOIN philsa_guest_profiles p ON p.id = participant.value WHERE game.session_id = ? AND game.id = ? AND ${verifiedWrite}
        ON CONFLICT DO UPDATE SET completed_at = excluded.completed_at WHERE philsa_completed_game_xp.completed_at IS NULL`)
        .bind(participantProfiles, sessionId, id, sessionId, courtIndex, mutationId));
      changes.push(db.prepare(`INSERT INTO philsa_open_play_rewards (session_id, player_id)
        SELECT s.id, p.id FROM json_each(?) participant JOIN philsa_guest_profiles p ON p.id = participant.value
        JOIN play_registrations r ON r.player = p.player_key JOIN play_sessions s ON s.id = r.session_id
        WHERE s.id = ? AND s.owner <> r.player AND r.checked_in_at IS NOT NULL AND r.join_points = 0 AND ${verifiedWrite}
        ON CONFLICT DO NOTHING`).bind(participantProfiles, sessionId, sessionId, courtIndex, mutationId));
    }
    if (winner !== null && rankedProfiles) {
      changes.push(db.prepare(`
        INSERT INTO philsa_ranked_results (session_id, match_id, player_id, won)
        SELECT ?, ?, profile.id, (CAST(participant.key AS INTEGER) / 2) = ?
        FROM json_each(?) participant JOIN philsa_guest_profiles profile ON profile.id = participant.value
        WHERE ${verifiedWrite}
        ON CONFLICT(session_id, match_id, player_id) DO UPDATE SET won = excluded.won
      `).bind(sessionId, id, winner, rankedProfiles, sessionId, courtIndex, mutationId));
    }
    if (!completed && current?.id === id && matchStatus(current) === "Final") {
      changes.push(db.prepare(`DELETE FROM play_session_games WHERE session_id = ? AND id = ? AND ${verifiedWrite}`)
        .bind(sessionId, id, sessionId, courtIndex, mutationId));
      changes.push(db.prepare(`DELETE FROM philsa_completed_game_xp WHERE session_id = ? AND match_id = ? AND ${verifiedWrite}`)
        .bind(sessionId, id, sessionId, courtIndex, mutationId));
      if (rankedProfiles) {
        changes.push(db.prepare(`DELETE FROM philsa_ranked_results WHERE session_id = ? AND match_id = ? AND ${verifiedWrite}`)
          .bind(sessionId, id, sessionId, courtIndex, mutationId));
      }
    }
    const [write] = await db.batch<MatchRow>(changes);
    const nextRow = write.results[0];
    if (!nextRow) return fail("The court, lineup, or scoring access changed. Review the latest court and try again.", 409);
    if (battleId || current?.battle) {
      const joined = await db.prepare(`${courtMatchesQuery} WHERE m.session_id = ? AND m.court_index = ? AND m.id = ?`)
        .bind(sessionId, courtIndex, id).first<MatchRow>();
      return Response.json({ match: joined ? displayMatch(joined) : displayMatch(nextRow, photoUrls) }, { headers });
    }
    return Response.json({ match: displayMatch(nextRow, photoUrls) }, { headers });
  } catch (error) {
    console.error("Failed to update a court match", error);
    return fail("The score could not be updated.", 503);
  }
}
