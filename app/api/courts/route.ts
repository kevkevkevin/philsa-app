import { getDatabase } from "@/db/runtime";
import { listCourts } from "@/lib/court-directory";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET() {
  const db = getDatabase();
  try {
    if (!db) throw new Error("Database unavailable");
    const courts = await listCourts(db);
    return Response.json({ courts: courts.map(({ archived: _archived, ...court }) => court) }, { headers });
  } catch (error) {
    console.error("Could not load the court directory", error);
    return Response.json({ error: "The court directory couldn’t be loaded." }, { status: 503, headers });
  }
}
