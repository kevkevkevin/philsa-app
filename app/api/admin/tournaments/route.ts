import { getDatabase } from "@/db/runtime";
import { adminIdentity } from "@/lib/admin-auth";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { createTournament, modifyTournament, scoreTournamentMatch, tournamentClubs, tournamentEntrants, tournamentFeed, tournamentOfficials } from "@/lib/tournament-storage";
import { isTournamentScoreAction, TournamentProblem } from "@/lib/tournaments";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

function failure(error: unknown) {
  if (error instanceof TournamentProblem) return Response.json({ error: error.message }, { status: error.status, headers });
  console.error("Tournament administration failed", error);
  return Response.json({ error: "Tournament administration is temporarily unavailable." }, { status: 503, headers });
}

export async function GET(request: Request) {
  try {
    const db = getDatabase();
    if (!db) throw new Error("Database unavailable");
    if (!await adminIdentity(db, request)) throw new TournamentProblem("Sign in as a PHILSA administrator.", 403);
    const params = new URL(request.url).searchParams;
    if (params.has("clubs")) return Response.json({ clubs: await tournamentClubs(db) }, { headers });
    if (params.has("scorers")) return Response.json({ scorers: await tournamentOfficials(db, (params.get("scorers") ?? "").trim().slice(0, 70)) }, { headers });
    if (params.has("players")) {
      const club = params.get("club");
      if (club !== null && !uuidPattern.test(club)) throw new TournamentProblem("Choose a valid club.");
      return Response.json({ players: await tournamentEntrants(db, (params.get("players") ?? "").trim().slice(0, 70), club) }, { headers });
    }
    const id = params.get("id");
    if (id && !uuidPattern.test(id)) throw new TournamentProblem("Tournament not found.", 404);
    const feed = await tournamentFeed(db, id, true);
    if (id && !feed.tournament) throw new TournamentProblem("Tournament not found.", 404);
    return Response.json(feed, { headers });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    if (!isAppJson(request)) throw new TournamentProblem("Invalid request.", 403);
    const db = getDatabase();
    if (!db) throw new Error("Database unavailable");
    if (!await adminIdentity(db, request)) throw new TournamentProblem("Sign in as a PHILSA administrator.", 403);
    const body = await request.json().catch(() => null) as Record<string, unknown> | null;
    if (body?.action === "create") return Response.json({ tournament: await createTournament(db, body.setup) }, { status: 201, headers });
    const { id, version } = body ?? {};
    if (body && typeof id === "string" && uuidPattern.test(id) && (body.action === "start-match" || isTournamentScoreAction(body.action)) && body.matchVersion !== undefined) {
      return Response.json({ tournament: await scoreTournamentMatch(db, id, body) }, { headers });
    }
    if (!body || typeof id !== "string" || !uuidPattern.test(id) || typeof version !== "number" || !Number.isSafeInteger(version) || version < 0) {
      throw new TournamentProblem("Choose a valid tournament and revision.");
    }
    return Response.json({ tournament: await modifyTournament(db, id, version, body) }, { headers });
  } catch (error) { return failure(error); }
}
