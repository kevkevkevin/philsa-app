import type { Database } from "@/db/runtime-types";
import { foundingClub } from "./clubs";
import { maxSessionCourts } from "./play";
import { uuidPattern } from "./guest";
import { isTournamentScoreAction, makeBracket, readTournamentCourt, readTournamentSetup, tournamentCourtKey, tournamentCourtScorer, TournamentProblem, updateTournamentMatch,
  type Tournament, type TournamentClub, type TournamentEntrant, type TournamentFeed, type TournamentOfficial, type TournamentSummary } from "./tournaments";

const summary = "id, title, venue, format, status, started_at AS startedAt, ended_at AS endedAt, version";
const publicStatus = "status IN ('live', 'completed')";
type Details = Pick<Tournament, "target" | "teams" | "matches" | "entries" | "courtScorers" | "winnerPhotos">;
const activeOfficial = `FROM philsa_guest_profiles p JOIN philsa_accounts a ON a.player_key = p.player_key
  WHERE a.deleted_at IS NULL AND a.moderation_status <> 'banned'`;
const denied = "Only the assigned scorer can score this court.";
const scoreConflict = "The score on this court changed. Review the latest score and try again.";

export async function readTournament(db: Database, id: string, admin: boolean) {
  const row = await db.prepare(`SELECT ${summary}, details FROM philsa_tournaments WHERE id = ? AND (${admin ? "1" : publicStatus})`)
    .bind(id).first<TournamentSummary & { details: string }>();
  if (!row) return null;
  const { details, ...fields } = row;
  return { ...fields, ...JSON.parse(details) as Details };
}

export function publicTournament(tournament: Tournament, viewerId?: string): Tournament {
  const { courtScorers, ...data } = tournament;
  return { ...data, courtScorers: courtScorers?.map(({ court, name }) => ({ court, name })),
    scoringCourts: tournament.status === "live" && viewerId ? courtScorers?.filter(({ playerId }) => playerId === viewerId).map(({ court }) => court) : undefined };
}

export async function tournamentFeed(db: Database, id: string | null, admin = false, summariesOnly = false, viewerId?: string): Promise<TournamentFeed> {
  const { results: tournaments } = await db.prepare(`SELECT ${summary} FROM philsa_tournaments ${admin ? "" : `WHERE ${publicStatus}`}
    ORDER BY status = 'live' DESC, created_at DESC, id LIMIT 80`).all<TournamentSummary>();
  const selected = id || tournaments[0]?.id;
  const tournament = selected && !summariesOnly ? await readTournament(db, selected, admin) : null;
  return { tournaments, tournament: tournament && !admin ? publicTournament(tournament, viewerId) : tournament };
}

export async function tournamentOfficials(db: Database, query: string) {
  return (await db.prepare(`SELECT p.id, p.display_name AS name, p.username ${activeOfficial}
    AND instr(lower(p.display_name || ' ' || p.username), ?) > 0 ORDER BY p.display_name COLLATE NOCASE, p.id LIMIT 25`)
    .bind(query.toLowerCase()).all<TournamentOfficial>()).results;
}

export async function tournamentViewer(db: Database, key: string) {
  return (await db.prepare(`SELECT p.id ${activeOfficial} AND p.player_key = ?`).bind(key).first<{ id: string }>())?.id;
}

export async function tournamentClubs(db: Database) {
  const { id, name, city } = foundingClub;
  const { results } = await db.prepare(`SELECT id, name, city FROM philsa_guest_clubs WHERE moderation_status = 'approved'
    ORDER BY name COLLATE NOCASE, city COLLATE NOCASE`).all<TournamentClub>();
  return [{ id, name, city }, ...results];
}

export async function tournamentEntrants(db: Database, query: string, clubId: string | null = null) {
  return (await db.prepare(`SELECT p.display_name AS name, p.username,
    CASE WHEN p.club_id = ? THEN ? ELSE coalesce(c.name, '') END AS club
    FROM philsa_guest_profiles p LEFT JOIN philsa_guest_clubs c ON c.id = p.club_id AND c.moderation_status = 'approved'
    LEFT JOIN philsa_accounts a ON a.player_key = p.player_key
    WHERE coalesce(a.moderation_status, 'approved') <> 'banned'
      AND (? IS NULL OR (p.club_id = ? AND (c.id IS NOT NULL OR p.club_id = ?)))
      AND instr(lower(p.display_name || ' ' || p.username), ?) > 0
    ORDER BY p.display_name COLLATE NOCASE, p.id LIMIT 30`)
    .bind(foundingClub.id, foundingClub.name, clubId, clubId, foundingClub.id, query.toLowerCase()).all<TournamentEntrant>()).results;
}

function encode({ target, teams, matches, entries, courtScorers, winnerPhotos }: Details) { return JSON.stringify({ target, teams, matches, entries, courtScorers, winnerPhotos }); }

function saveTournament(db: Database, next: Tournament, expectedVersion: number, officialId?: string) {
  return db.prepare(`UPDATE philsa_tournaments SET title = ?, venue = ?, format = ?, status = ?, details = ?, started_at = ?, ended_at = ?, version = ?
    WHERE id = ? AND version = ? AND (? <> 'live' OR NOT EXISTS (SELECT 1 FROM philsa_tournaments WHERE status = 'live' AND id <> ?))
      AND (? IS NULL OR EXISTS (SELECT 1 ${activeOfficial} AND p.id = ?)) RETURNING id`)
    .bind(next.title, next.venue, next.format, next.status, encode(next), next.startedAt, next.endedAt, next.version,
      next.id, expectedVersion, next.status, next.id, officialId ?? null, officialId ?? null).first();
}

export async function scoreTournamentMatch(db: Database, id: string, body: Record<string, unknown>, officialId?: string) {
  const { action, matchId, matchVersion } = body;
  if ((!isTournamentScoreAction(action) && (officialId || action !== "start-match")) || typeof matchId !== "number" || !Number.isSafeInteger(matchId) || matchId < 1 ||
    typeof matchVersion !== "number" || !Number.isSafeInteger(matchVersion) || matchVersion < 0) {
    throw new TournamentProblem("Choose a valid match and score revision.");
  }
  // A score on another court may advance the tournament revision without changing this match.
  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await readTournament(db, id, !officialId);
    if (!current) throw new TournamentProblem("Tournament not found.", 404);
    const match = current.matches.find((item) => item.id === matchId);
    if (!match) throw new TournamentProblem("Match not found.", 404);
    if (officialId && tournamentCourtScorer(current, match.court)?.playerId !== officialId) throw new TournamentProblem(denied, 403);
    if (current.status !== "live") throw new TournamentProblem("This tournament is closed for scoring.", 409);
    if ((match.revision ?? 0) !== matchVersion) throw new TournamentProblem(scoreConflict, 409);
    const next = { ...current, version: current.version + 1, matches: updateTournamentMatch(current, body, new Date().toISOString()) };
    if (await saveTournament(db, next, current.version, officialId)) return officialId ? publicTournament(next, officialId) : next;
    if (officialId && !await db.prepare(`SELECT 1 ${activeOfficial} AND p.id = ?`).bind(officialId).first()) throw new TournamentProblem(denied, 403);
  }
  throw new TournamentProblem("The tournament is receiving scores on several courts. Try again.", 409);
}

async function assignTournamentScorer(db: Database, current: Tournament, body: Record<string, unknown>) {
  if (current.status !== "draft" && current.status !== "live") throw new TournamentProblem("This tournament has ended.", 409);
  const court = readTournamentCourt(body.court);
  const existing = tournamentCourtScorer(current, court);
  if (body.previousPlayerId !== undefined && (existing?.playerId ?? null) !== body.previousPlayerId) {
    throw new TournamentProblem("The assigned scorer changed. Review the court assignment and try again.", 409);
  }
  const scorers = (current.courtScorers ?? []).filter((entry) => entry !== existing);
  const { playerId } = body;
  if (playerId !== null) {
    if (typeof playerId !== "string" || !uuidPattern.test(playerId)) throw new TournamentProblem("Choose a PHILSA player to score this court.");
    if (scorers.length >= maxSessionCourts) throw new TournamentProblem(`Assign scorers on up to ${maxSessionCourts} courts.`);
    const official = await db.prepare(`SELECT p.display_name AS name ${activeOfficial} AND p.id = ?`).bind(playerId).first<{ name: string }>();
    if (!official) throw new TournamentProblem("Choose an active PHILSA account with a player profile.");
    const playedCourt = current.matches.find((match) => tournamentCourtKey(match.court) === tournamentCourtKey(court))?.court;
    scorers.push({ court: existing?.court ?? playedCourt ?? court, name: official.name, playerId });
  }
  const saved = await db.prepare(`UPDATE philsa_tournaments SET details = json_set(details, '$.courtScorers', json(?)), version = version + 1
    WHERE id = ? AND status IN ('draft', 'live') AND json_extract(details, '$.courtScorers') IS ?
    RETURNING ${summary}, details`).bind(JSON.stringify(scorers), current.id, current.courtScorers ? JSON.stringify(current.courtScorers) : null)
    .first<TournamentSummary & { details: string }>();
  if (!saved) throw new TournamentProblem("Court assignments changed. Review the latest assignments and try again.", 409);
  const { details, ...row } = saved;
  return { ...row, ...JSON.parse(details) as Details };
}

export async function createTournament(db: Database, input: unknown) {
  const setup = readTournamentSetup(input);
  const tournament: Tournament = { ...setup, id: crypto.randomUUID(), status: "draft", startedAt: null, endedAt: null,
    version: 0, matches: makeBracket(setup.teams, setup.format) };
  await db.prepare(`INSERT INTO philsa_tournaments (id, title, venue, format, status, details, created_at)
    VALUES (?, ?, ?, ?, 'draft', ?, ?)`)
    .bind(tournament.id, tournament.title, tournament.venue, tournament.format, encode(tournament), new Date().toISOString()).run();
  return tournament;
}

export async function modifyTournament(db: Database, id: string, version: number, body: Record<string, unknown>) {
  const current = await readTournament(db, id, true);
  if (!current) throw new TournamentProblem("Tournament not found.", 404);
  if (body.action === "assign-scorer") return assignTournamentScorer(db, current, body);
  if (version !== current.version) throw new TournamentProblem("The tournament changed. Review the latest scores and try again.", 409);
  const now = new Date().toISOString();
  let next: Tournament = { ...current, version: version + 1 };

  switch (body.action) {
    case "save-draft": {
      if (current.status !== "draft") throw new TournamentProblem("Only drafts can change format or pairs.", 409);
      const setup = readTournamentSetup(body.setup);
      next = { ...next, ...setup, matches: makeBracket(setup.teams, setup.format) };
      break;
    }
    case "activate":
      if (current.status !== "draft") throw new TournamentProblem("Only a draft can be activated.", 409);
      next = { ...next, status: "live", startedAt: now };
      break;
    case "complete":
      if (current.status !== "live" || current.matches.some(({ status }) => status !== "final" && status !== "bye")) {
        throw new TournamentProblem("Finish every match before publishing the results.", 409);
      }
      next = { ...next, status: "completed", endedAt: now };
      break;
    case "cancel":
      if (current.status !== "draft" && current.status !== "live") throw new TournamentProblem("This tournament has ended.", 409);
      next = { ...next, status: "cancelled", endedAt: now };
      break;
    case "start-match":
    case "save-score":
    case "finish-match":
      if (current.status !== "live") throw new TournamentProblem("Activate the tournament before scoring.", 409);
      next.matches = updateTournamentMatch(current, body, now);
      break;
    default:
      throw new TournamentProblem("Choose a tournament action.");
  }

  const saved = await saveTournament(db, next, version);
  if (!saved) throw new TournamentProblem(body.action === "activate" ? "Another tournament is live, or this draft changed. Refresh and try again." :
    "The tournament changed. Review the latest scores and try again.", 409);
  return next;
}
