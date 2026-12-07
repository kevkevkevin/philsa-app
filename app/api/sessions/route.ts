import { getDatabase } from "@/db/runtime";
import type { Database } from "@/db/runtime-types";
import { googleMaps, levels, maxSessionCourts, type Level, type Session } from "@/lib/play";

import { isAppJson, uuidPattern } from "@/lib/guest";
import { sessionPlayer } from "@/lib/account";
import { liveWindow } from "@/lib/live-matches";
import { pointsPerOpenPlay } from "@/lib/leaderboard";
import { playerPhotoColumn } from "@/lib/player-photo";
import type { PlayerAvatar, PlayerSkill } from "@/lib/players";
import { playerStatusMessage } from "@/lib/moderation";

export const dynamic = "force-dynamic";

const hour = 3600000;

type PlayRow = {
  id: string; owner: string; title: string; venue: string; court: string; courts_json: string;
  map_url: string; starts_at: string; ended_at: string | null; duration: number; capacity: number;
  level: Level; notes: string; host: string; price_halalas: number | null; player: string | null; name: string | null;
  avatar: PlayerAvatar | null; photoUrl: string | null; join_points: number | null;
  profile_id: string | null; username: string | null; skill_level: PlayerSkill | null; play_reward: number; has_recap: number;
};

async function listSessions(db: Database, key: string) {
  const threshold = new Date(Date.now() - 6 * hour).toISOString();
  const recent = new Date(Date.now() - liveWindow).toISOString();
  const { results } = await db.prepare(`
    WITH player_key AS (SELECT ? AS key), recapped AS (
      SELECT p.*, p.ended_at IS NOT NULL AND (p.owner = viewer.key OR EXISTS (
        SELECT 1 FROM play_registrations member WHERE member.session_id = p.id AND member.player = viewer.key
      ) OR p.id IN (
        SELECT xp.session_id FROM philsa_completed_game_xp xp
        WHERE xp.player_id = (SELECT id FROM philsa_guest_profiles WHERE player_key = viewer.key)
      )) AS has_recap FROM play_sessions p CROSS JOIN player_key viewer
    )
    SELECT s.*, r.player, r.name, r.join_points, coalesce(linked.avatar, guest.avatar) AS avatar, guest.username, guest.skill_level,
      CASE WHEN linked.id IS NULL AND coalesce(a.moderation_status, 'approved') <> 'banned' THEN ${playerPhotoColumn("guest.id")} END AS photoUrl,
      CASE WHEN a.player_key IS NOT NULL AND a.moderation_status <> 'banned' AND r.linked_profile_id IS NULL THEN guest.id END AS profile_id,
      EXISTS (SELECT 1 FROM philsa_open_play_rewards bonus WHERE bonus.player_id = guest.id AND bonus.session_id = s.id) AS play_reward
    FROM (SELECT * FROM recapped p
          WHERE (p.ended_at IS NULL AND (p.starts_at >= ? OR EXISTS (
            SELECT 1 FROM play_court_matches m WHERE m.session_id = p.id AND m.updated_at >= ?
          ))) OR p.ended_at >= ? OR p.has_recap
          ORDER BY p.ended_at IS NOT NULL, p.has_recap DESC, CASE WHEN p.ended_at IS NULL THEN p.starts_at END, p.ended_at DESC, p.id LIMIT 150) s
    LEFT JOIN play_registrations r ON r.session_id = s.id
    LEFT JOIN philsa_guest_profiles guest ON guest.player_key = r.player
    LEFT JOIN philsa_linked_profiles linked ON linked.id = r.linked_profile_id
    LEFT JOIN philsa_accounts a ON a.player_key = r.player
    ORDER BY s.ended_at IS NOT NULL, CASE WHEN s.ended_at IS NULL THEN s.starts_at END, s.ended_at DESC, s.id, r.joined_at, r.player
  `).bind(key, threshold, recent, recent).all<PlayRow>();
  const sessions = new Map<string, Session>();
  for (const row of results) {
    let session = sessions.get(row.id);
    if (!session) {
      session = {
        id: row.id, title: row.title, venue: row.venue, court: row.court,
        courts: storedCourts(row),
        mapUrl: row.map_url, startsAt: row.starts_at, endedAt: row.ended_at, duration: row.duration,
        capacity: row.capacity, level: row.level, notes: row.notes, host: row.host, priceHalalas: row.price_halalas,
        players: [], roster: [], joined: false, owned: row.owner === key, myJoinPoints: 0, hasRecap: Boolean(row.has_recap),
      };
      sessions.set(row.id, session);
    }
    if (row.name) {
      session.players.push(row.name);
      session.roster?.push({ name: row.name, avatar: row.avatar ?? undefined, photoUrl: row.photoUrl, host: row.player === row.owner, profileId: row.profile_id ?? undefined,
        username: row.profile_id ? row.username ?? undefined : undefined, skill: row.profile_id ? row.skill_level ?? undefined : undefined });
    }
    if (row.player === key) {
      session.joined = true;
      session.myJoinPoints = row.play_reward ? pointsPerOpenPlay : row.join_points ?? 0;
    }
  }
  return [...sessions.values()];
}

function readText(value: unknown, limit: number) {
  return typeof value === "string" && value.length <= limit ? value.trim() : "";
}

function readCourts(value: unknown) {
  if (!Array.isArray(value) || value.length < 1 || value.length > maxSessionCourts) {
    throw new Error(`Choose 1 to ${maxSessionCourts} courts.`);
  }
  const courts = value.map((name) => readText(name, 40));
  if (courts.some((name) => !name)) throw new Error("Give each court a name or number of up to 40 characters.");
  if (new Set(courts.map((name) => name.toLowerCase())).size !== courts.length) {
    throw new Error("Use a different name or number for each court.");
  }
  return courts;
}

function storedCourts(row: PlayRow) {
  try {
    return readCourts(JSON.parse(row.courts_json));
  } catch {
    return [row.court];
  }
}

function readSession(body: Record<string, unknown>) {
  const title = readText(body.title, 70);
  const venue = readText(body.venue, 120);
  const host = readText(body.host, 40);
  const notes = readText(body.notes, 500);
  const level = body.level as Level;
  const priceHalalas = body.priceHalalas ?? null;
  const duration = Number(body.duration);
  const capacity = Number(body.capacity);
  const starts = new Date(readText(body.startsAt, 35));
  const time = starts.getTime();
  if (!title || !venue || !host || !levels.includes(level)) {
    throw new Error("Fill in the session name, venue, host and level.");
  }
  const courts = readCourts(body.courts === undefined ? [body.court] : body.courts);
  if (!Number.isInteger(capacity) || capacity < 4 || capacity > 40) throw new Error("Choose 4 to 40 players.");
  if (!Number.isInteger(duration) || duration < 30 || duration > 360) throw new Error("Choose a duration of 30 minutes to 6 hours.");
  if (priceHalalas !== null && (typeof priceHalalas !== "number" || !Number.isSafeInteger(priceHalalas) || priceHalalas < 0)) {
    throw new Error("Enter a valid price in SAR.");
  }
  if (!Number.isFinite(time) || time <= Date.now() || time > Date.now() + 24 * 365 * hour) {
    throw new Error("Choose a future start time within the next year.");
  }
  const suppliedLink = typeof body.mapUrl === "string" ? body.mapUrl.trim() : "";
  let mapUrl = googleMaps(`${venue}, Jeddah, Saudi Arabia`);
  if (suppliedLink) {
    const url = URL.canParse(suppliedLink) && new URL(suppliedLink);
    if (!url || url.protocol !== "https:" || url.username || url.password || suppliedLink.length > 1000) {
      throw new Error("Enter a valid HTTPS map link.");
    }
    mapUrl = url.href;
  }
  return { title, venue, courts, host, notes, level, duration, capacity, priceHalalas, startsAt: starts.toISOString(), mapUrl };
}

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return Response.json({ error: "The session database is unavailable." }, { status: 503 });
  try {
    const { key, headers } = await sessionPlayer(db, request, true);
    return Response.json({ sessions: await listSessions(db, key ?? "") }, { headers });
  } catch (error) {
    console.error("Failed to load open play sessions", error);
    return Response.json({ error: "Sessions could not be loaded. Try again shortly." }, { status: 503 });
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) {
    return Response.json({ error: "Invalid request." }, { status: 403 });
  }

  const db = getDatabase();
  if (!db) return Response.json({ error: "The session database is unavailable." }, { status: 503 });
  const { key, signedIn, status, headers } = await sessionPlayer(db, request, true);
  const fail = (error: string, status = 400) => Response.json({ error }, { status, headers });
  if (!key) return fail(signedIn ? playerStatusMessage(status) : "Log in to host or join open play.", signedIn ? 403 : 401);

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || Array.isArray(body)) return fail("Invalid request.");

  try {
    if (body.action === "create") {
      if (signedIn) {
        const profile = await db.prepare("SELECT display_name FROM philsa_guest_profiles WHERE player_key = ?")
          .bind(key).first<{ display_name: string }>();
        if (!profile) return fail("Create your player profile before hosting.", 403);
        body.host = profile.display_name;
      }
      let session;
      try {
        session = readSession(body);
      } catch (error) {
        return fail(error instanceof Error ? error.message : "Check the session details.");
      }
      const id = crypto.randomUUID();
      await db.batch([
        db.prepare(`
          INSERT INTO play_sessions (id, owner, title, venue, court, courts_json, map_url, starts_at, duration, capacity, level, notes, host, price_halalas)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(id, key, session.title, session.venue, session.courts[0], JSON.stringify(session.courts), session.mapUrl,
          session.startsAt, session.duration, session.capacity, session.level, session.notes, session.host, session.priceHalalas),
        db.prepare("INSERT INTO play_registrations (session_id, player, name, joined_at) VALUES (?, ?, ?, ?)")
          .bind(id, key, session.host, new Date().toISOString()),
      ]);
      return Response.json({ id }, { status: 201, headers });
    }

    const id = readText(body.id, 36);
    if (!uuidPattern.test(id)) return fail("Session not found.", 404);
    if (body.action === "join") {
      const profile = await db.prepare("SELECT display_name FROM philsa_guest_profiles WHERE player_key = ?")
        .bind(key).first<{ display_name: string }>();
      const name = profile?.display_name;
      if (!name) return fail("Create your player profile to join open play.", 403);
      const now = new Date().toISOString();
      const result = await db.prepare(`
        INSERT INTO play_registrations (session_id, player, name, joined_at)
        SELECT ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1 FROM play_sessions s WHERE s.id = ? AND s.starts_at > ? AND s.ended_at IS NULL
          AND s.capacity > (SELECT COUNT(*) FROM play_registrations r WHERE r.session_id = s.id)
        )
        ON CONFLICT DO NOTHING
      `).bind(id, key, name, now, id, now).run();
      if (!result.meta.changes) {
        const existing = await db.prepare(`
          SELECT 1 FROM play_registrations r JOIN play_sessions s ON s.id = r.session_id
          WHERE r.session_id = ? AND r.player = ? AND s.ended_at IS NULL
        `)
          .bind(id, key).first();
        if (!existing) return fail("This session is full, has started, or is no longer available.", 409);
      }
      return Response.json({ id, awardedPoints: 0 }, { headers });
    } else if (body.action === "leave") {
      const result = await db.prepare(`
        DELETE FROM play_registrations WHERE session_id = ? AND player = ?
        AND EXISTS (SELECT 1 FROM play_sessions WHERE id = ? AND owner <> ? AND ended_at IS NULL)
        AND NOT EXISTS (SELECT 1 FROM philsa_points_battles b JOIN philsa_battle_players bp ON bp.battle_id = b.id
          JOIN philsa_guest_profiles p ON p.id = bp.player_id WHERE b.session_id = ? AND b.status = 'live' AND p.player_key = ?)
      `).bind(id, key, id, key, id, key).run();
      if (!result.meta.changes) return fail("This spot could not be removed. A live Points Battle must finish or be refunded first.", 409);
    } else if (body.action === "end") {
      const now = new Date().toISOString();
      const [session] = await db.batch<{ ended_at: string }>([
        db.prepare(`
          UPDATE play_sessions SET ended_at = coalesce(ended_at, ?) WHERE id = ? AND owner = ?
          RETURNING ended_at
        `).bind(now, id, key),
        db.prepare(`
          UPDATE play_court_matches SET ended = 1, version = version + 1, updated_at = ?, mutation_id = NULL
          WHERE session_id = ? AND ended = 0 AND completed = 0 AND EXISTS (
            SELECT 1 FROM play_sessions WHERE id = ? AND owner = ? AND ended_at IS NOT NULL
          )
        `).bind(now, id, id, key),
      ]);
      if (!session.results[0]) return fail("Only the host can end this session.", 403);
      return Response.json({ id, endedAt: session.results[0].ended_at }, { headers });
    } else if (body.action === "cancel") {
      const result = await db.prepare("DELETE FROM play_sessions WHERE id = ? AND owner = ? AND ended_at IS NULL").bind(id, key).run();
      if (!result.meta.changes) return fail("Only the host can cancel an open session.", 403);
    } else {
      return fail("Invalid action.");
    }

    return Response.json({ id }, { headers });
  } catch (error) {
    console.error("Failed to update open play session", error);
    return fail("The session could not be updated. Try again shortly.", 503);
  }
}
