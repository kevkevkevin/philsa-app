import { getDatabase } from "@/db/runtime";
import { uuidPattern } from "@/lib/guest";
import { tournamentFeed } from "@/lib/tournament-storage";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  if (id && !uuidPattern.test(id)) return Response.json({ error: "Tournament not found." }, { status: 404, headers });
  try {
    const db = getDatabase();
    if (!db) throw new Error("Database unavailable");
    const summariesOnly = params.has("summary");
    const feed = await tournamentFeed(db, id, false, summariesOnly);
    if (id && !summariesOnly && !feed.tournament) return Response.json({ error: "Tournament not found." }, { status: 404, headers });
    return Response.json(feed, { headers });
  } catch (error) {
    console.error("Tournament feed failed", error);
    return Response.json({ error: "Tournaments couldn’t be loaded." }, { status: 503, headers });
  }
}
