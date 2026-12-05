import { getDatabase } from "@/db/runtime";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { authConfig, sessionPlayer } from "@/lib/account";
import { clubBannerUrl } from "@/lib/club-banners";
import { foundingClub } from "@/lib/clubs";
import { playerStatusMessage } from "@/lib/moderation";
import { matchCategory, nameLockDays, playerFields, skillLevels, type Club, type MatchResult, type Player, type PlayerFields } from "@/lib/players";
import { gameWinner, targets, type DoublesSetup } from "@/lib/side-out";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
const columns = "id, display_name, username, avatar, city, skill_level, club_id, match_category, names_locked_until";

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
      db.prepare(`SELECT id, name, city, description, website, banner_key, moderation_status AS status, created_by = ? AS owned
        FROM philsa_guest_clubs WHERE moderation_status = 'approved' OR created_by = ? ORDER BY name, city`)
        .bind(key ?? "", key ?? "").all<Omit<Club, "owned"> & { banner_key: string | null; owned: number }>(),
      profileKey ? db.prepare("SELECT skill_level, match_category FROM philsa_match_preferences WHERE player_key = ?").bind(profileKey)
        .first<Pick<PlayerFields, "skill_level" | "match_category">>() : null,
    ]);
    return Response.json({ player, signedIn, status, authEnabled: Boolean(authConfig()), preferences, clubs: [foundingClub, ...clubs.results.map(({ banner_key, owned, ...club }) =>
      ({ ...club, owned: Boolean(owned), bannerUrl: banner_key ? clubBannerUrl(club.id, banner_key) : undefined }))] }, { headers });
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
    const key = access.key ?? (action === "save" && access.status === "pending" ? access.accountKey : undefined);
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
      if (fields.club_id !== null && fields.club_id !== foundingClub.id && !await db.prepare(`SELECT id FROM philsa_guest_clubs
        WHERE id = ? AND (moderation_status = 'approved' OR id = (SELECT club_id FROM philsa_guest_profiles WHERE player_key = ?))`)
        .bind(fields.club_id, key).first()) {
        return fail("Choose a club from the directory or leave the club blank.", 400);
      }
      const now = new Date();
      const lockUntil = new Date(now.getTime() + nameLockDays * 86400000).toISOString();
      const player = await db.prepare(`
        INSERT INTO philsa_guest_profiles (player_key, id, display_name, username, avatar, city, skill_level, club_id, match_category, names_locked_until)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(player_key) DO UPDATE SET display_name=excluded.display_name, username=excluded.username, avatar=excluded.avatar,
          city=excluded.city, skill_level=excluded.skill_level, club_id=excluded.club_id,
          match_category=CASE WHEN ? THEN excluded.match_category ELSE philsa_guest_profiles.match_category END,
          names_locked_until=CASE WHEN philsa_guest_profiles.display_name <> excluded.display_name OR philsa_guest_profiles.username <> excluded.username
            THEN excluded.names_locked_until ELSE philsa_guest_profiles.names_locked_until END
        WHERE (philsa_guest_profiles.display_name = excluded.display_name AND philsa_guest_profiles.username = excluded.username)
          OR philsa_guest_profiles.names_locked_until IS NULL OR philsa_guest_profiles.names_locked_until <= ?
        RETURNING ${columns}
      `).bind(key, crypto.randomUUID(), fields.display_name, fields.username, fields.avatar, fields.city, fields.skill_level, fields.club_id,
        fields.match_category ?? null, lockUntil, Number(Object.hasOwn(input, "match_category")), now.toISOString()).first<Player>();
      if (!player) return fail("Your display name and username can only be changed once every 30 days.", 409);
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
      if (name.length < 2 || city.length < 2) return fail("Enter a club name and city.", 400);
      if (website !== null) {
        if (!URL.canParse(website)) return fail("Use an HTTPS website link.", 400);
        const url = new URL(website);
        if (url.protocol !== "https:" || url.username || url.password) return fail("Use an HTTPS website link.", 400);
      }
      const lookup = JSON.stringify([name.toLowerCase(), city.toLowerCase()]);
      if (lookup === JSON.stringify([foundingClub.name.toLowerCase(), foundingClub.city.toLowerCase()])) return fail("That club is already listed.", 409);
      const club = await db.prepare(`
        INSERT INTO philsa_guest_clubs (id, created_by, name, city, lookup, description, website, moderation_status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
        RETURNING id, name, city, description, website, moderation_status AS status
      `).bind(crypto.randomUUID(), key, name, city, lookup, description, website).first<Club>();
      return Response.json({ club: { ...club, owned: true } }, { headers });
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
