import type { Database } from "@/db/runtime-types";
import { foundingClub } from "./clubs";
import { makeBracket, readTournamentSetup, TournamentProblem, updateTournamentMatch,
  type Tournament, type TournamentClub, type TournamentEntrant, type TournamentFeed, type TournamentSummary } from "./tournaments";

const summary = "id, title, venue, format, status, started_at AS startedAt, ended_at AS endedAt, version";
const publicStatus = "status IN ('live', 'completed')";
type Details = Pick<Tournament, "target" | "teams" | "matches" | "entries">;

async function readTournament(db: Database, id: string, admin: boolean) {
  const row = await db.prepare(`SELECT ${summary}, details FROM philsa_tournaments WHERE id = ? AND (${admin ? "1" : publicStatus})`)
    .bind(id).first<TournamentSummary & { details: string }>();
  if (!row) return null;
  const { details, ...fields } = row;
  return { ...fields, ...JSON.parse(details) as Details };
}

export async function tournamentFeed(db: Database, id: string | null, admin = false, summariesOnly = false): Promise<TournamentFeed> {
  const { results: tournaments } = await db.prepare(`SELECT ${summary} FROM philsa_tournaments ${admin ? "" : `WHERE ${publicStatus}`}
    ORDER BY status = 'live' DESC, created_at DESC, id LIMIT 80`).all<TournamentSummary>();
  const selected = id || tournaments[0]?.id;
  return { tournaments, tournament: selected && !summariesOnly ? await readTournament(db, selected, admin) : null };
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

function encode({ target, teams, matches, entries }: Details) { return JSON.stringify({ target, teams, matches, entries }); }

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

  const saved = await db.prepare(`UPDATE philsa_tournaments SET title = ?, venue = ?, format = ?, status = ?, details = ?, started_at = ?, ended_at = ?, version = ?
    WHERE id = ? AND version = ? AND (? <> 'live' OR NOT EXISTS (SELECT 1 FROM philsa_tournaments WHERE status = 'live' AND id <> ?)) RETURNING id`)
    .bind(next.title, next.venue, next.format, next.status, encode(next), next.startedAt, next.endedAt, next.version, id, version, next.status, id).first();
  if (!saved) throw new TournamentProblem(body.action === "activate" ? "Another tournament is live, or this draft changed. Refresh and try again." :
    "The tournament changed. Review the latest scores and try again.", 409);
  return next;
}
