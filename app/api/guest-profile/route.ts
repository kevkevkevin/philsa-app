import { getDatabase } from "@/db/runtime";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { authConfig, sessionPlayer } from "@/lib/account";
import { clubBannerUrl } from "@/lib/club-banners";
import { foundingClub } from "@/lib/clubs";
import { playerPhotoColumn } from "@/lib/player-photo";
import { playerStatusMessage } from "@/lib/moderation";
import { matchCategory, nameLockDays, playerFields, skillLevels, type Club, type MatchResult, type Player, type PlayerFields } from "@/lib/players";
import { gameWinner, targets, type DoublesSetup } from "@/lib/side-out";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const columns = `id, display_name, username, avatar, city, skill_level, club_id, match_category, names_locked_until, requested_club_id, club_request_status,
  ${playerPhotoColumn("philsa_guest_profiles.id")} AS photoUrl`;

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Player profiles are unavailable.", 503);
  const { searchParams } = new URL(request.url);
  try {
    const { key, accountKey, status, signedIn } = await sessionPlayer(db, request);
    const profileKey = accountKey ?? key;
    if (searchParams.has("offset")) {
      if (!profileKey) return fail("Open your profile first.", 401);
      const offset = Number(searchParams.get("offset"));
      if (!Number.isSafeInteger(offset) || offset < 0) return fail("Invalid history page.", 400);
      const { results } = await db.prepare(`
        SELECT result FROM philsa_guest_match_history WHERE player_key = ? ORDER BY played_at DESC, id DESC LIMIT 13 OFFSET ?
      `).bind(profileKey, offset).all<{ result: string }>();
      return Response.json({ history: results.map(({ result }) => JSON.parse(result)) }, { headers });
    }
    const [player, clubs, preferences] = await Promise.all([
      profileKey ? db.prepare(`SELECT ${columns} FROM philsa_guest_profiles WHERE player_key = ?`).bind(profileKey).first<Player>() : null,
      db.prepare(`WITH viewer AS (SELECT ? AS player_key), visible_clubs AS (
        SELECT c.id, c.name, c.city, c.description, c.website, c.banner_key, c.moderation_status AS status, c.join_policy AS joinPolicy,
          c.created_by = viewer.player_key AS owned,
          (c.created_by = viewer.player_key OR coalesce(chair.player_key = viewer.player_key, 0)) AS managesMembership
        FROM philsa_guest_clubs c CROSS JOIN viewer LEFT JOIN philsa_guest_profiles chair ON chair.id = c.chairman_id
        WHERE c.moderation_status = 'approved' OR c.created_by = viewer.player_key OR chair.player_key = viewer.player_key
      ) SELECT c.*, CASE WHEN c.managesMembership THEN (
        SELECT count(*) FROM philsa_guest_profiles p LEFT JOIN philsa_accounts a ON a.player_key = p.player_key
        WHERE p.requested_club_id = c.id AND p.club_request_status = 'pending' AND coalesce(a.moderation_status, 'approved') <> 'banned'
      ) ELSE 0 END AS membershipRequests FROM visible_clubs c ORDER BY c.name, c.city`)
        .bind(key ?? "").all<Omit<Club, "owned" | "managesMembership"> & { banner_key: string | null; owned: number; managesMembership: number }>(),
      profileKey ? db.prepare("SELECT skill_level, match_category FROM philsa_match_preferences WHERE player_key = ?").bind(profileKey)
        .first<Pick<PlayerFields, "skill_level" | "match_category">>() : null,
    ]);
    return Response.json({ player, signedIn, status, authEnabled: Boolean(authConfig()), preferences, clubs: [foundingClub, ...clubs.results.map(({ banner_key, owned, managesMembership, ...club }) =>
      ({ ...club, owned: Boolean(owned), managesMembership: Boolean(managesMembership), bannerUrl: banner_key ? clubBannerUrl(club.id, banner_key) : undefined }))] }, { headers });
  } catch (error) {
    console.error("Failed to load guest profile data", error);
    return fail("Player profiles couldn’t be loaded.", 503);
  }
}

function text(value: unknown, max: number) {
  return typeof value === "string" && value.length <= max ? value.trim() : "";
}

function readResult(value: unknown): MatchResult {
  if (!value || typeof value !== "object") throw new Error("Match result is missing.");
  const match = value as MatchResult;
  const players = [match.team_a, match.team_b];
  if (!uuidPattern.test(match.id) || (match.session_id !== null && !uuidPattern.test(match.session_id)) ||
      !text(match.venue, 120) || !text(match.court, 40) || !text(match.first_server, 40) || !text(match.first_receiver, 40) ||
      !targets.includes(match.target as DoublesSetup["target"]) || ![match.score_a, match.score_b].every((score) => Number.isInteger(score) && score >= 0) ||
      gameWinner([match.score_a, match.score_b], match.target) === null || !text(match.played_at, 35) || !Number.isFinite(Date.parse(match.played_at)) ||
      players.some((team) => !Array.isArray(team) || team.length !== 2 || team.some((name) => !text(name, 40)))) {
    throw new Error("This match result is invalid.");
  }
  const { id, session_id, venue, court, team_a, team_b, score_a, score_b, target, first_server, first_receiver, played_at } = match;
  return { id, session_id, venue, court, team_a, team_b, score_a, score_b, target, first_server, first_receiver, played_at };
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Player profiles are unavailable.", 503);
  const body = await request.json().catch(() => null) as { action?: string; input?: Record<string, unknown> } | null;
  if (!body?.input || typeof body.input !== "object") return fail("Invalid request.", 400);
  const { action, input } = body;
  try {
    const access = await sessionPlayer(db, request);
    const { key } = access;
    if (!key) return fail(access.signedIn ? playerStatusMessage(access.status) : "Log in before saving your profile.", access.signedIn ? 403 : 401);
    if (action === "save") {
      let fields: PlayerFields;
      try {
        fields = playerFields({
          display_name: text(input.display_name, 40), username: text(input.username, 24), avatar: text(input.avatar, 10) as PlayerFields["avatar"],
          city: text(input.city, 60), skill_level: input.skill_level as PlayerFields["skill_level"],
          club_id: input.club_id === null ? null : text(input.club_id, 36),
          match_category: matchCategory(input.match_category),
        });
      } catch (error) { return fail(error instanceof Error ? error.message : "Check your profile details.", 400); }
      const now = new Date();
      const nowIso = now.toISOString();
      const lockUntil = new Date(now.getTime() + nameLockDays * 86400000).toISOString();
      const player = await db.prepare(`
        WITH membership AS (
          SELECT request.player_key, request.choice, p.club_id AS active_club, p.requested_club_id AS existing_request,
            p.club_request_status AS request_status, p.club_requested_at AS requested_at, c.join_policy,
            request.choice IS p.club_id AS unchanged
          FROM (SELECT ? AS player_key, ? AS choice) request
          LEFT JOIN philsa_guest_profiles p ON p.player_key = request.player_key
          LEFT JOIN philsa_guest_clubs c ON c.id = request.choice AND c.moderation_status = 'approved'
          WHERE request.choice IS NULL OR request.choice = ? OR c.id IS NOT NULL OR request.choice IS p.club_id
        )
        INSERT INTO philsa_guest_profiles (player_key, id, display_name, username, avatar, city, skill_level, club_id, match_category, names_locked_until,
          requested_club_id, club_request_status, club_requested_at)
        SELECT player_key, ?, ?, ?, ?, ?, ?, CASE WHEN join_policy = 'approval' THEN active_club ELSE choice END, ?, ?,
          CASE WHEN unchanged THEN existing_request WHEN join_policy = 'approval' THEN choice END,
          CASE WHEN unchanged THEN request_status WHEN join_policy = 'approval' THEN 'pending' END,
          CASE WHEN unchanged OR (choice = existing_request AND request_status = 'pending' AND join_policy = 'approval') THEN requested_at
            WHEN join_policy = 'approval' THEN ? END
        FROM membership WHERE 1
        ON CONFLICT(player_key) DO UPDATE SET display_name=excluded.display_name, username=excluded.username, avatar=excluded.avatar,
          city=excluded.city, skill_level=excluded.skill_level, club_id=excluded.club_id,
          requested_club_id=excluded.requested_club_id, club_request_status=excluded.club_request_status, club_requested_at=excluded.club_requested_at,
          match_category=CASE WHEN ? THEN excluded.match_category ELSE philsa_guest_profiles.match_category END,
          names_locked_until=CASE WHEN philsa_guest_profiles.display_name <> excluded.display_name OR philsa_guest_profiles.username <> excluded.username
            THEN excluded.names_locked_until ELSE philsa_guest_profiles.names_locked_until END
        WHERE (philsa_guest_profiles.display_name = excluded.display_name AND philsa_guest_profiles.username = excluded.username)
          OR philsa_guest_profiles.names_locked_until IS NULL OR philsa_guest_profiles.names_locked_until <= ?
        RETURNING ${columns}
      `).bind(key, fields.club_id, foundingClub.id, crypto.randomUUID(), fields.display_name, fields.username, fields.avatar, fields.city, fields.skill_level,
        fields.match_category ?? null, lockUntil, nowIso, Number(Object.hasOwn(input, "match_category")), nowIso).first<Player>();
      if (!player) {
        if (fields.club_id && fields.club_id !== foundingClub.id && !await db.prepare(`SELECT id FROM philsa_guest_clubs
          WHERE id = ? AND (moderation_status = 'approved' OR id = (SELECT club_id FROM philsa_guest_profiles WHERE player_key = ?))`)
          .bind(fields.club_id, key).first()) return fail("Choose a club from the directory or leave the club blank.", 400);
        return fail("Your display name and username can only be changed once every 30 days.", 409);
      }
      return Response.json({ player }, { headers });
    }
    if (action === "preferences") {
      const skill = skillLevels.find((level) => level.value === input.skill_level);
      if (!skill) return fail("Choose your skill level.", 400);
      await db.prepare(`
        INSERT INTO philsa_match_preferences (player_key, skill_level, match_category) VALUES (?, ?, ?)
        ON CONFLICT(player_key) DO UPDATE SET skill_level = excluded.skill_level, match_category = excluded.match_category
      `).bind(key, skill.value, matchCategory(input.match_category)).run();
      return Response.json({ saved: true }, { headers });
    }
    if (!await db.prepare("SELECT id FROM philsa_guest_profiles WHERE player_key = ?").bind(key).first()) return fail("Create a player profile first.", 403);
    if (action === "club") {
      const name = text(input.name, 70);
      const city = text(input.city, 60);
      const description = text(input.description, 420);
      const website = input.website === null ? null : text(input.website, 500);
      const joinPolicy = input.joinPolicy ?? "open";
      if (joinPolicy !== "open" && joinPolicy !== "approval") return fail("Choose how new members can join.", 400);
      if (name.length < 2 || city.length < 2) return fail("Enter a club name and city.", 400);
      if (website !== null) {
        if (!URL.canParse(website)) return fail("Use an HTTPS website link.", 400);
        const url = new URL(website);
        if (url.protocol !== "https:" || url.username || url.password) return fail("Use an HTTPS website link.", 400);
      }
      const lookup = JSON.stringify([name.toLowerCase(), city.toLowerCase()]);
      if (lookup === JSON.stringify([foundingClub.name.toLowerCase(), foundingClub.city.toLowerCase()])) return fail("That club is already listed.", 409);
      const club = await db.prepare(`
        INSERT INTO philsa_guest_clubs (id, created_by, name, city, lookup, description, website, moderation_status, join_policy) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)
        RETURNING id, name, city, description, website, moderation_status AS status, join_policy AS joinPolicy
      `).bind(crypto.randomUUID(), key, name, city, lookup, description, website, joinPolicy).first<Club>();
      return Response.json({ club: { ...club, owned: true, managesMembership: true } }, { headers });
    }
    if (action === "record_match") {
      let match: MatchResult;
      try { match = readResult(input); }
      catch (error) { return fail(error instanceof Error ? error.message : "Check the match result.", 400); }
      await db.prepare(`
        INSERT INTO philsa_guest_match_history (player_key, id, result, played_at) VALUES (?, ?, ?, ?)
        ON CONFLICT(player_key, id) DO UPDATE SET result = excluded.result, played_at = excluded.played_at
      `).bind(key, match.id, JSON.stringify(match), new Date(match.played_at).toISOString()).run();
      return Response.json({ saved: true }, { headers });
    }
    return fail("Invalid profile action.", 400);
  } catch (error) {
    if (error instanceof Error && (error.message.includes("UNIQUE constraint failed") || error.cause?.toString().includes("UNIQUE constraint failed"))) {
      return fail(action === "save" ? "That username is already taken." : "A club with that name is already listed in this city.", 409);
    }
    console.error("Failed to update guest profile data", error);
    return fail("Player data couldn’t be saved.", 503);
  }
}
