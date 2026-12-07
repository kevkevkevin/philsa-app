import { getDatabase } from "@/db/runtime";
import { sessionPlayer } from "@/lib/account";
import { nextAchievement } from "@/lib/achievements";
import { openPlayXp, readPlayProgress } from "@/lib/challenge-storage";
import { uuidPattern } from "@/lib/guest";
import { courtNames, displayMatch, gameRoster, registeredPlayers, rosterId, type HostedRow, type MatchRow } from "@/lib/hosted-storage";
import { matchStatus } from "@/lib/live-matches";
import type { OpenPlayRecap, RecapGame } from "@/lib/open-play-recap";
import { otherTeam, playerTeam, type PlayerIndex, type Score } from "@/lib/side-out";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

type RecapSession = HostedRow & { player_name: string; profile_id: string | null };
type ArchivedGame = {
  id: string; court_index: number; roster_ids: string | null; players: string; score_a: number; score_b: number;
  completed_at: string; won: 0 | 1 | null;
};

export async function GET(request: Request) {
  const db = getDatabase();
  if (!db) return fail("Open Play recaps are temporarily unavailable.", 503);
  const id = new URL(request.url).searchParams.get("id");
  if (!id || !uuidPattern.test(id)) return fail("Open Play recap couldn’t be found.", 404);

  try {
    const { key } = await sessionPlayer(db, request);
    if (!key) return fail("Sign in to see your Open Play recap.", 403);
    const session = await db.prepare(`SELECT s.id, s.title, s.venue, s.starts_at, s.ended_at, s.court, s.courts_json,
        coalesce(p.display_name, member.name, s.host) AS player_name, p.id AS profile_id
      FROM play_sessions s LEFT JOIN philsa_guest_profiles p ON p.player_key = ?
      LEFT JOIN play_registrations member ON member.session_id = s.id AND member.player = ?
      WHERE s.id = ? AND (s.owner = ? OR member.player IS NOT NULL OR EXISTS (
        SELECT 1 FROM philsa_completed_game_xp xp WHERE xp.session_id = s.id AND xp.player_id = p.id
      ))`).bind(key, key, id, key).first<RecapSession>();
    if (!session) return fail("Open Play recap couldn’t be found.", 404);
    if (!session.ended_at) return fail("Your recap will be ready when the host ends Open Play.", 409);

    const profile = session.profile_id;
    const [roster, ownId, archived, courts, xp, progress] = await Promise.all([
      registeredPlayers(db, id), rosterId(id, key),
      db.prepare(`SELECT g.*, ranked.won FROM play_session_games g LEFT JOIN philsa_ranked_results ranked
        ON ranked.session_id = g.session_id AND ranked.match_id = g.id AND ranked.player_id = ?
        WHERE g.session_id = ?`).bind(profile, id).all<ArchivedGame>(),
      db.prepare(`SELECT m.* FROM play_court_matches m WHERE m.session_id = ? AND (m.completed = 1 OR m.ended = 0)
        AND NOT EXISTS (SELECT 1 FROM play_session_games g WHERE g.session_id = m.session_id AND g.id = m.id)`)
        .bind(id).all<MatchRow>(),
      profile ? openPlayXp(db, profile, id) : { matchXp: 0, challengeXp: 0 },
      profile ? db.prepare("SELECT count(*) AS wins FROM philsa_ranked_results WHERE player_id = ? AND won = 1")
        .bind(profile).first<{ wins: number }>().then((row) => readPlayProgress(db, profile, row?.wins ?? 0, new Date())) : null,
    ]);
    const courtLabels = courtNames(session);
    const games: RecapGame[] = [];

    function addGame(gameId: string, court: number, names: string[], ids: string | null, score: Score, completedAt: string, won?: ArchivedGame["won"]) {
      const index = gameRoster(ids, names, roster).indexOf(ownId) as PlayerIndex | -1;
      if (index < 0 && won == null) return;
      const winner = score[0] > score[1] ? 0 : 1;
      const team = index === -1 ? (won === 1 ? winner : otherTeam[winner]) : playerTeam(index);
      games.push({ id: gameId, court: courtLabels[court] ?? `Court ${court + 1}`, completedAt,
        score: [score[team], score[otherTeam[team]]], opponentNames: names.slice(otherTeam[team] * 2, otherTeam[team] * 2 + 2),
        partnerName: index < 0 ? undefined : names[index ^ 1],
      });
    }
    for (const game of archived.results) {
      addGame(game.id, game.court_index, JSON.parse(game.players), game.roster_ids, [game.score_a, game.score_b], game.completed_at, game.won);
    }
    for (const row of courts.results) {
      const match = displayMatch(row);
      if (matchStatus(match) === "Final") addGame(match.id, row.court_index, match.setup.players, row.roster_ids, match.state.score, row.updated_at);
    }
    games.sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.id.localeCompare(b.id));

    const recap: OpenPlayRecap = {
      title: session.title, venue: session.venue, startsAt: session.starts_at, playerName: session.player_name, games,
      wins: games.filter(({ score }) => score[0] > score[1]).length,
      ...xp, badge: progress ? nextAchievement(progress.achievements) : null, hasProfile: Boolean(profile),
    };
    return Response.json({ recap }, { headers });
  } catch (error) {
    console.error("Could not load Open Play recap", error);
    return fail("Your Open Play recap couldn’t be loaded.", 503);
  }
}
