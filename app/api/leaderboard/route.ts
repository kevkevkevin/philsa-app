import { sessionPlayer } from "@/lib/account";
import { getDatabase } from "@/db/runtime";
import { divisions, pointsPerGame, pointsPerOpenPlay, startingPoints, type Division, type PersonalProgress, type PersonalRank, type RankedPlayer } from "@/lib/leaderboard";
import { battleBalance } from "@/lib/battle-storage";
import { playerXp, readPlayProgress } from "@/lib/challenge-storage";
import { playerPhotoColumn } from "@/lib/player-photo";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const pageSize = 25;
const scoreTotals = `
  SELECT p.id, p.display_name AS name, p.avatar, ${playerPhotoColumn("p.id")} AS photoUrl, p.skill_level AS skill,
    p.player_key, '' AS linked_at,
    count(CASE r.won WHEN 1 THEN 1 END) AS wins,
    count(CASE r.won WHEN 0 THEN 1 END) AS losses,
    ${pointsPerOpenPlay} * (SELECT count(*) FROM philsa_open_play_rewards reward WHERE reward.player_id = p.id) AS openPlayPoints
  FROM philsa_guest_profiles p LEFT JOIN philsa_ranked_results r ON r.player_id = p.id
  LEFT JOIN philsa_accounts a ON a.player_key = p.player_key
  WHERE coalesce(a.moderation_status, 'approved') <> 'banned'
  GROUP BY p.id
  UNION ALL
  SELECT p.id, p.display_name AS name, p.avatar, NULL AS photoUrl, p.skill_level AS skill, p.player_key, p.updated_at AS linked_at,
    0 AS wins, 0 AS losses,
    coalesce((SELECT sum(j.join_points) FROM play_registrations j WHERE j.linked_profile_id = p.id), 0) AS openPlayPoints
  FROM philsa_linked_profiles p
  LEFT JOIN philsa_accounts a ON a.player_key = p.player_key
  WHERE coalesce(a.moderation_status, 'approved') <> 'banned'
`;
const scoreColumns = "id, name, avatar, photoUrl, skill, wins, losses, openPlayPoints";

type Totals = Omit<RankedPlayer, "points">;

function withPoints<T extends Totals>(player: T) {
  return { ...player, points: startingPoints + (player.wins - player.losses) * pointsPerGame };
}

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return Response.json({ error: "The leaderboard is unavailable." }, { status: 503, headers });

  const { searchParams } = new URL(request.url);
  const division = searchParams.get("division") ?? "beginner";
  const page = Number(searchParams.get("page") ?? "1");
  const offset = (page - 1) * pageSize;
  if (!Object.hasOwn(divisions, division) || !Number.isSafeInteger(offset) || offset < 0) {
    return Response.json({ error: "Choose a valid leaderboard division or page." }, { status: 400, headers });
  }

  try {
    const { key } = await sessionPlayer(db, request);
    const me = key ? db.prepare(`
      WITH totals AS (${scoreTotals})
      SELECT ${scoreColumns}, ${battleBalance("totals.id")} AS battlePoints,
        ${playerXp("totals.id")} AS xp
      FROM totals WHERE player_key = ? ORDER BY linked_at <> '', linked_at DESC LIMIT 1
    `).bind(key)
      .first<Omit<PersonalRank, "points">>().then((player) => player ? withPoints(player) : null) : null;
    if (searchParams.has("me")) {
      const player = await me;
      const progress = player ? await readPlayProgress(db, player.id, player.wins, new Date()) : { weekly: null, achievements: null };
      return Response.json({ me: player, ...progress } satisfies PersonalProgress, { headers });
    }

    const { min, max } = divisions[division as Division];
    const [standings, currentPlayer] = await Promise.all([
      db.prepare(`
        WITH totals AS (${scoreTotals})
        SELECT ${scoreColumns}, rank() OVER (ORDER BY (wins - losses) DESC, wins DESC) AS rank
        FROM totals WHERE skill BETWEEN ? AND ?
        ORDER BY rank, name COLLATE NOCASE, id LIMIT ? OFFSET ?
      `).bind(min, max, pageSize + 1, offset).all<Totals & { rank: number }>(),
      me,
    ]);
    return Response.json({
      players: standings.results.slice(0, pageSize).map(withPoints),
      me: currentPlayer,
      hasMore: standings.results.length > pageSize,
    }, { headers });
  } catch (error) {
    console.error("Could not load the leaderboard", error);
    return Response.json({ error: "The leaderboard couldn’t be loaded." }, { status: 503, headers });
  }
}
