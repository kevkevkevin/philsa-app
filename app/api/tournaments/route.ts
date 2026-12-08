import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { isAppJson, uuidPattern } from "@/lib/guest";
import { scoreTournamentMatch, tournamentFeed, tournamentViewer } from "@/lib/tournament-storage";
import { isTournamentScoreAction, TournamentProblem } from "@/lib/tournaments";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

async function activeViewer(db: NonNullable<ReturnType<typeof getDatabase>>, request: Request) {
  const { key, signedIn } = await sessionPlayer(db, request);
  return key && signedIn ? tournamentViewer(db, key) : undefined;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (id && !uuidPattern.test(id)) return Response.json({ error: "Tournament not found." }, { status: 404, headers });
  try {
    const db = getDatabase();
    if (!db) throw new Error("Database unavailable");
    const summariesOnly = params.has("summary");
    const viewer = summariesOnly ? undefined : await activeViewer(db, request);
    const feed = await tournamentFeed(db, id, false, summariesOnly, viewer);
    if (id && !summariesOnly && !feed.tournament) return Response.json({ error: "Tournament not found." }, { status: 404, headers });
    return Response.json(feed, { headers });
  } catch (error) {
    console.error("Tournament feed failed", error);
    return Response.json({ error: "Tournaments couldn’t be loaded." }, { status: 503, headers });
  }
}

export async function POST(request: Request) {
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  if (!body || !isTournamentScoreAction(body.action)) return fail("Only admins can manage tournaments and assign scorers.", 403);
  if (typeof body.id !== "string" || !uuidPattern.test(body.id)) return fail("Tournament not found.", 404);
  const db = getDatabase();
  if (!db) return fail("Tournament scoring is unavailable.", 503);
  try {
    const viewer = await activeViewer(db, request);
    if (!viewer) return fail("Sign in as the assigned scorer.", 403);
    return Response.json({ tournament: await scoreTournamentMatch(db, body.id, body, viewer) }, { headers });
  } catch (error) {
    if (error instanceof TournamentProblem) return fail(error.message, error.status);
    console.error("Tournament scoring failed", error);
    return fail("The score couldn’t be saved.", 503);
  }
}
