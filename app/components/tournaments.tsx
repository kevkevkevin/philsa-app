"use client";

import { useEffect, useState, type ReactNode } from "react";
import { ArrowRight, Flame, MapPin, Trophy, UsersRound } from "lucide-react";
import { displayDate, jeddahTime } from "@/lib/play";
import { durationLabel, matchSeconds, pairStats, tournamentCourtKey, tournamentCourtMatch, tournamentCourtScorer, tournamentFormats, tournamentWinners,
  type Tournament, type TournamentFeed, type TournamentMatch, type TournamentScoreAction, type TournamentSummary, type TournamentTeam } from "@/lib/tournaments";
import { positions } from "@/lib/side-out";
import { tournamentWinnerPhotoUrl } from "@/lib/tournament-photos";
import { CourtFace } from "./court-board";
import { TournamentScorekeeper } from "./tournament-scorekeeper";
import { Dialog } from "./ui";
import { ImageUploadForm } from "./image-upload-form";

export async function tournamentRequest<T>(path: string, signal?: AbortSignal, body?: object) {
  const response = await fetch(path, body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { cache: "no-store", signal });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || "The tournament couldn’t be loaded.");
  return data;
}

export function useTournamentFeed(enabled: boolean, summaryOnly = false, id?: string, retry = 0) {
  const [result, setResult] = useState<{ key: string; data?: TournamentFeed; error?: string }>();
  const key = summaryOnly ? "summary" : id ?? "all";
  useEffect(() => {
    if (!enabled) return;
    let request: AbortController | undefined;
    async function load() {
      if (document.hidden) return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const query = summaryOnly ? "?summary" : id ? `?id=${encodeURIComponent(id)}` : "";
      try {
        const data = await tournamentRequest<TournamentFeed>(`/api/tournaments${query}`, controller.signal);
        if (!controller.signal.aborted) setResult({ key, data });
      } catch (error) {
        if (!controller.signal.aborted) setResult((previous) => ({ key, data: previous?.key === key ? previous.data : undefined,
          error: error instanceof Error ? error.message : "The tournament couldn’t be loaded." }));
      }
    }
    void load();
    const timer = window.setInterval(load, summaryOnly ? 10000 : 3500);
    document.addEventListener("visibilitychange", load);
    return () => { request?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [enabled, id, key, summaryOnly, retry]);
  return result?.key === key ? result : undefined;
}

export function TournamentBanner({ tournament, open }: { tournament: TournamentSummary; open: () => void }) {
  return <button className="tournament-banner" type="button" onClick={open}>
    <span className="tournament-flame" aria-hidden="true"><Flame size={30} fill="currentColor" /></span>
    <span><span className="tournament-banner-label">ONGOING TOURNAMENT</span><strong>{tournament.title}</strong></span>
    <ArrowRight size={22} aria-hidden="true" />
  </button>;
}

function Pair({ team, fallback }: { team?: TournamentTeam; fallback?: string }) {
  return <div className="tournament-pair">
    <strong>{team?.name ?? fallback ?? "Waiting for a pair"}</strong>
    {team?.players.map((player) => <div className="tournament-player" key={player.name}><span>{player.name}</span>{player.club && <small>{player.club}</small>}</div>)}
  </div>;
}

function WinnerPhoto({ src, name }: { src?: string; name: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img className="tournament-winner-photo" src={src} alt={`${name}, tournament champions`} onError={() => setFailed(true)} /> :
    <div className="tournament-winner-photo tournament-winner-placeholder" aria-hidden="true"><Trophy size={48} /></div>;
}

function CompletedPairStats({ stats }: { stats: ReturnType<typeof pairStats> }) {
  return <section className="tournament-final-stats" aria-label="Pair stats">
    <h3>Pair stats</h3>
    <div className="tournament-pair-stats-grid">{stats.map(({ team, wins, losses, scored, allowed, seconds }) => <article className="tournament-pair-stat" key={team.id} aria-label={team.name}>
      <Pair team={team} />
      <dl><div><dt>Played</dt><dd>{wins + losses}</dd></div><div><dt>Wins</dt><dd>{wins}</dd></div><div><dt>Losses</dt><dd>{losses}</dd></div>
        <div><dt>Points for</dt><dd>{scored}</dd></div><div><dt>Points against</dt><dd>{allowed}</dd></div><div><dt>Point diff.</dt><dd>{scored - allowed}</dd></div>
        <div><dt>Time played</dt><dd>{durationLabel(seconds)}</dd></div></dl>
    </article>)}</div>
  </section>;
}

function MatchCard({ match, teams, now, action }: {
  match: TournamentMatch; teams: TournamentTeam[]; now: number; action?: ReactNode;
}) {
  const played = match.status === "live" || match.status === "final";
  const time = durationLabel(matchSeconds(match, now));
  return <article className={`tournament-match tournament-match-${match.status}`} aria-label={`Match ${match.id}`}>
    <div className="tournament-match-header"><strong>Match {match.id}</strong>
      <span className="tournament-match-status">{match.status === "live" ? "Live" : match.status === "final" ? "Final" : match.status === "bye" ? "Bye" : "Upcoming"}</span></div>
    {match.teams.map((id, index) => <div className={`tournament-match-side${id !== null && id === match.winner ? " tournament-match-winner" : ""}`} key={index}>
      <Pair team={teams.find((team) => team.id === id)} fallback={match.status === "bye" ? "No opponent" : match.from ? `Winner of match ${match.from[index]}` : undefined} />
      {played && <strong className="tournament-score">{match.score[index]}</strong>}
    </div>)}
    {match.startedAt && <p className="tournament-match-time">
      {match.court} · <time dateTime={match.startedAt}>{jeddahTime(match.startedAt)}</time>
      {match.finishedAt && <> to <time dateTime={match.finishedAt}>{jeddahTime(match.finishedAt)}</time></>} · {time} {match.finishedAt ? "played" : "elapsed"}
    </p>}
    {action}
  </article>;
}

export function TournamentBoard({ tournament, onMatch, onCourt, canScore, uploadWinnerPhoto, preview = false }: {
  tournament: Tournament; onMatch?: (match: TournamentMatch) => void; onCourt?: (match: TournamentMatch) => void;
  canScore?: (match: TournamentMatch) => boolean; uploadWinnerPhoto?: (teamId: number, file: File) => Promise<void>; preview?: boolean;
}) {
  const showLive = tournament.status === "live" && Boolean(onCourt);
  const completed = tournament.status === "completed";
  const [selection, setSelection] = useState<{ status: Tournament["status"]; tab: "live" | "bracket" | "stats" }>();
  const activeTab = selection?.status === tournament.status ? selection.tab : completed ? "stats" : showLive && !onMatch ? "live" : "bracket";
  const setTab = (tab: "live" | "bracket" | "stats") => setSelection({ status: tournament.status, tab });
  const [now, setNow] = useState(() => Date.now());
  const liveMatches = tournament.status === "live" ? tournament.matches.filter(({ status }) => status === "live") : [];
  const hasLiveMatch = liveMatches.length > 0;
  useEffect(() => {
    if (!hasLiveMatch) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasLiveMatch]);
  const rounds = Array.from(new Set(tournament.matches.map(({ round }) => round)));
  const winners = tournamentWinners(tournament);
  const stats = pairStats(tournament);
  const elimination = tournament.format === "single-elimination";
  const live = tournament.status === "live";

  return <div className="tournament-board">
    {winners.length > 0 && <section className="tournament-champion" aria-label="Tournament winners">
      <h2><Trophy size={23} aria-hidden="true" /> {winners.length === 1 ? "Tournament champions" : "Joint champions"}</h2>
      <div className="tournament-winners-grid">{winners.map((team) => {
        const version = tournament.winnerPhotos?.[team.id];
        const image = version ? tournamentWinnerPhotoUrl(tournament.id, team.id, version) : undefined;
        return <article key={team.id} className="tournament-winner-card" aria-label={team.name}>
          <WinnerPhoto key={image} src={image} name={team.name} />
          <Pair team={team} />
          {uploadWinnerPhoto && <details className="club-banner-tools">
            <summary>{image ? "Replace winner photo" : "Add winner photo"}</summary>
            <ImageUploadForm label={`Winner photo for ${team.name}`} action={image ? "Replace photo" : "Upload winner photo"}
              success="Winner photo published." previewClass="tournament-winner-photo" upload={(file) => uploadWinnerPhoto(team.id, file)} />
          </details>}
        </article>;
      })}</div>
    </section>}
    {!preview && <div className="tabs" role="group" aria-label="Tournament view">
      {showLive && <button className="tab" type="button" aria-pressed={activeTab === "live"} onClick={() => setTab("live")}>Live scores</button>}
      <button className="tab" type="button" aria-pressed={activeTab === "bracket"} onClick={() => setTab("bracket")}>{elimination ? "Bracket" : "Match schedule"}</button>
      <button className="tab" type="button" aria-pressed={activeTab === "stats"} onClick={() => setTab("stats")}>{elimination || completed ? "Pair stats" : "Standings"}</button>
    </div>}
    {activeTab === "live" ? liveMatches.length ? <div className="court-board-grid" aria-label="Live tournament matches">
      {liveMatches.map((match) => {
        const court = tournamentCourtMatch(tournament, match);
        if (!court) return null;
        const official = tournamentCourtScorer(tournament, match.court);
        const scores = Boolean(canScore?.(match));
        return <article className="court-board-card tournament-live-court" key={match.id} aria-label={match.court}>
          <div className="court-board-card-heading"><h3>{match.court}</h3><span className="court-status status-live">Live</span></div>
          <p className="tournament-match-time">Match {match.id} · {durationLabel(matchSeconds(match, now))} elapsed{official && ` · Scorer ${official.name}`}</p>
          <CourtFace match={court} compact />
          <div className="tournament-court-pairs">{match.teams.map((id, team) => {
            const pair = tournament.teams.find((entry) => entry.id === id);
            const clubs = [...new Set(pair?.players.map(({ club }) => club).filter(Boolean))];
            return <div key={id}><strong>{team === 0 ? "A" : "B"} · {pair?.name}</strong>{clubs.length > 0 && <small>{clubs.join(" · ")}</small>}</div>;
          })}</div>
          <p className="court-board-call">{positions(court.setup, court.state).call}</p>
          <button type="button" className={`button ${scores ? "button-primary" : "button-soft"} wide`} onClick={() => onCourt?.(match)}>
            {scores ? "Keep score" : "View court"}<span className="sr-only"> on {match.court}</span></button>
        </article>;
      })}
    </div> : <p className="profile-empty" role="status">Live scores will appear when a match starts.</p>
    : activeTab === "bracket" ? <div className={`tournament-rounds${elimination ? " tournament-elimination" : ""}`}>
      {rounds.map((round) => <section className="tournament-round" aria-label={`Round ${round}`} key={round}>
        <h3>{elimination && round === rounds.length ? "Final" : elimination && round === rounds.length - 1 ? "Semifinals" : `Round ${round}`}</h3>
        <div className="tournament-matches">{tournament.matches.filter((match) => match.round === round).map((match) => <MatchCard key={match.id} match={match} teams={tournament.teams}
          now={tournament.status === "cancelled" && tournament.endedAt ? Date.parse(tournament.endedAt) : now} action={onMatch && live && (match.status === "live" || (match.status === "waiting" && match.teams.every((team) => team !== null))) &&
            <button type="button" className="button button-secondary" onClick={() => onMatch(match)}>{match.status === "live" ? "Keep score" : "Start match"}<span className="sr-only"> {match.id}</span></button>} />)}</div>
      </section>)}
    </div> : completed ? <CompletedPairStats stats={stats} /> : <div className="tournament-table-panel">
      <p className="profile-empty">{elimination ? "Totals from finished matches." : "Standings use wins, then point difference, then points scored. Exact ties share a place."}</p>
      <div className="tournament-table-scroll"><table className="tournament-table">
        <thead><tr><th scope="col">Pair</th><th scope="col">Wins</th><th scope="col">Losses</th><th scope="col">For</th><th scope="col">Against</th><th scope="col">Diff</th><th scope="col">Time</th></tr></thead>
        <tbody>{stats.map(({ team, wins, losses, scored, allowed, seconds }) => <tr key={team.id}><th scope="row"><Pair team={team} /></th>
          <td>{wins}</td><td>{losses}</td><td>{scored}</td><td>{allowed}</td><td>{scored - allowed}</td><td>{durationLabel(seconds)}</td></tr>)}</tbody>
      </table></div>
    </div>}
  </div>;
}

export function TournamentsScreen() {
  const [id, setId] = useState<string>();
  const [selected, setSelected] = useState<{ id: string; matchId: number }>();
  const [lastSaved, setLastSaved] = useState<Tournament>();
  const [retry, setRetry] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const feed = useTournamentFeed(true, false, id, retry);
  const fetched = feed?.data?.tournament;
  const event = fetched && lastSaved?.id === fetched.id && lastSaved.version > fetched.version ? lastSaved : fetched;
  const match = event && selected?.id === event.id ? event.matches.find(({ id }) => id === selected.matchId) : undefined;
  const archive = feed?.data?.tournaments ?? [];
  const canScore = (match: TournamentMatch) => !feed?.error && Boolean(event?.scoringCourts?.some((court) => tournamentCourtKey(court) === tournamentCourtKey(match.court)));

  async function score(action: TournamentScoreAction) {
    if (!event || pending) return false;
    setPending(true);
    setError("");
    try {
      const { tournament } = await tournamentRequest<{ tournament: Tournament }>("/api/tournaments", undefined, { id: event.id, ...action });
      setLastSaved(tournament);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The score couldn’t be saved.");
      setRetry((count) => count + 1);
      return false;
    } finally { setPending(false); }
  }

  return <section className="screen tournaments-screen">
    <header className="screen-heading"><div><h1>Tournaments</h1></div></header>
    {feed?.error && <p className="load-error" role="status">{feed.error}</p>}
    {!feed && <p role="status">Loading tournaments…</p>}
    {feed?.data && !event && <div className="empty"><Trophy size={27} /><p>Tournaments will appear here when they go live.</p></div>}
    {archive.length > 1 && <label className="tournament-picker">Tournament<select value={event?.id ?? id ?? ""} onChange={(change) => setId(change.target.value)}>
      {archive.map((item) => <option key={item.id} value={item.id}>{item.title}{item.status === "live" ? " · Live" : " · Results"}</option>)}
    </select></label>}
    {event && <>
      <header className="tournament-heading"><div><span className="tournament-match-status">{event.status === "live" ? "Live tournament" : "Final results"}</span>
        <h2>{event.title}</h2><p><MapPin size={16} /> {event.venue}{event.startedAt ? ` · ${displayDate(event.startedAt)}` : ""}</p>
      </div><p><UsersRound size={17} /> {tournamentFormats[event.format]} · {event.entries?.mode === "clubs" ? `${event.entries.groups.length} clubs · ` : ""}{event.teams.length} pairs · to {event.target}</p></header>
      <TournamentBoard key={event.id} tournament={event} canScore={canScore} onCourt={(court) => {
        setError(""); setSelected({ id: event.id, matchId: court.id });
      }} />
    </>}
    {match && event && <Dialog key={`${event.id}:${match.id}`} title={match.court} description={`Match ${match.id} · ${event.title}`} scorekeeper
      onClose={() => { if (!pending) { setSelected(undefined); setError(""); } }}>
      {error && <p role="alert" className="form-error">{error}</p>}
      <TournamentScorekeeper tournament={event} match={match} canScore={canScore(match)} pending={pending} submit={score} />
    </Dialog>}
  </section>;
}
