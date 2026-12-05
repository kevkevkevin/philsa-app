"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { CalendarDays, Check, ListChecks, MapPin, Play, UsersRound } from "lucide-react";
import { availablePlayers, suggestLineup, type HostedCourt, type HostedDashboard, type HostedPlay as PlaySummary, type RosterPlayer } from "@/lib/hosted-play";
import { displayDate, jeddahTime } from "@/lib/play";
import { matchCategory, matchCategoryLabels, skillLevels, type MatchCategory } from "@/lib/players";
import { targets, type DoublesSetup } from "@/lib/side-out";
import { Pickleball, PlayerPortrait } from "./player-art";
import { EndSessionButton } from "./end-session";

async function hostedRequest<T>(path = "", body?: unknown): Promise<T> {
  const response = await fetch("/api/hosted-play" + path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Hosted open play couldn’t be loaded.");
  return data;
}

export function HostedPlayList({ manage, create }: { manage: (id: string) => void; create: () => void }) {
  const [plays, setPlays] = useState<PlaySummary[]>();
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setError("");
    try { setPlays((await hostedRequest<{ sessions: PlaySummary[] }>()).sessions); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t load your sessions."); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <div className="load-error" role="alert"><span>{error}</span><button type="button" className="text-link" onClick={() => void load()}>Try again</button></div>;
  if (!plays) return <p role="status">Loading your hosted open play…</p>;
  if (!plays.length) return <div className="empty"><CalendarDays size={27} /><h3>You haven’t hosted open play yet</h3>
    <button type="button" className="button button-primary" onClick={create}>Host open play</button></div>;
  return <ul className="hosted-plays">
    {plays.map((play) => <li key={play.id} className="form-panel">
      <div><h3>{play.title}</h3><p>{play.venue} · {displayDate(play.startsAt)} at {jeddahTime(play.startsAt)}</p>
        <small>{play.playerCount}/{play.capacity} players · {play.courts.length} {play.courts.length === 1 ? "court" : "courts"}{play.endedAt ? " · Ended" : ""}</small></div>
      <button className="button button-secondary" type="button" onClick={() => manage(play.id)}>{play.endedAt ? "View results" : "Manage"}<span className="sr-only"> {play.title}</span></button>
    </li>)}
  </ul>;
}

function Roster({ roster, changing, checkIn }: {
  roster: RosterPlayer[]; changing?: string; checkIn?: (player: RosterPlayer) => void;
}) {
  return <section className="form-panel hosted-roster" aria-labelledby="host-roster">
    <h2 id="host-roster"><ListChecks size={19} /> Player roster</h2>
    <ul className={checkIn ? undefined : "hosted-roster-closed"}>{roster.map((player) => {
      const level = skillLevels.find((option) => option.value === player.skill);
      return <li key={player.id}>
        <div className="host-player">
          <PlayerPortrait avatar={player.avatar} name={player.name} size={34} />
          <div><strong>{player.label}</strong>
            <small>{level ? `${level.value}.0 ${level.name}` : "Unrated"}{player.category ? ` · ${matchCategoryLabels[player.category]}` : ""}</small></div>
        </div>
        <div className="host-player-stats"><span className={player.playing || player.checkedIn ? "is-here" : ""}>
          {player.playing ? "On court" : player.checkedIn ? "Arrived" : "Not arrived"}</span>
          <strong>{player.games} {player.games === 1 ? "game" : "games"}</strong>
        </div>
        {checkIn && <button type="button" className={`button ${player.checkedIn ? "button-secondary" : "button-soft"}`}
          aria-label={`${player.checkedIn ? "Undo check-in for" : "Check in"} ${player.label}`}
          onClick={() => checkIn(player)} disabled={player.playing || !!changing}>
          {changing === player.id ? "Saving…" : player.checkedIn ? <><Check size={15} /> Undo check-in</> : "Check in"}
        </button>}
      </li>;
    })}</ul>
    {!roster.length && <p className="profile-empty">Players who join this open play will appear here.</p>}
  </section>;
}

function MatchBuilder({ data, pending, start, score }: {
  data: HostedDashboard; pending: boolean;
  start: (court: HostedCourt, roster: RosterPlayer[], target: DoublesSetup["target"]) => void;
  score: (court: HostedCourt) => void;
}) {
  const [selection, setSelection] = useState<number | undefined>();
  const [category, setCategory] = useState<MatchCategory | "">("");
  const [manual, setManual] = useState(false);
  const [chosen, setChosen] = useState<string[]>(["", "", "", ""]);
  const [target, setTarget] = useState<DoublesSetup["target"]>(11);
  const court = data.courts.find((row) => row.index === selection) ?? data.courts.find((row) => row.status !== "Live") ?? data.courts[0];
  const players = availablePlayers(data.roster, category);
  const recommended = suggestLineup(players);
  const lineup = manual ? chosen.map((id) => players.find((player) => player.id === id)) : recommended;
  const ready = lineup.length === 4 && lineup.every((player) => player);
  const free = court.status !== "Live";
  const teams = ["Team A player 1", "Team A player 2", "Team B player 1", "Team B player 2"];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && free) start(court, lineup.filter((player): player is RosterPlayer => !!player), target);
  }

  return <form className="form-panel hosted-builder dialog-stack" onSubmit={submit}>
    <h2><Pickleball size={22} /> Start a match</h2>
    <label>Court<select value={court.index} onChange={(event) => setSelection(Number(event.target.value))}>
      {data.courts.map((row) => <option key={row.index} value={row.index}>{row.name} · {row.status}</option>)}
    </select></label>
    {free ? <>
      <div className="field-pair">
        <label>Pairing method<select value={manual ? "manual" : "rating"} onChange={(event) => setManual(event.target.value === "manual")}>
          <option value="rating">Balance by rating</option><option value="manual">Manual lineup</option>
        </select></label>
        <label>Match group<select value={category} onChange={(event) => { setCategory(matchCategory(event.target.value) ?? ""); setChosen(["", "", "", ""]); }}>
          <option value="">All players</option><option value="women">Women only</option><option value="men">Men only</option>
        </select></label>
      </div>
      {players.length < 4 ? <p className="profile-empty">Check in four available players{category ? " in this group" : ""} to start a match.</p>
        : manual ? <div className="field-pair">
          {teams.map((label, index) => {
            const selected = players.some((player) => player.id === chosen[index]) ? chosen[index] : "";
            return <label key={label}>{label}<select value={selected} required onChange={(event) =>
              setChosen((current) => current.map((value, i) => i === index ? event.target.value : value))}>
              <option value="">Choose player</option>
              {players.filter((player) => player.id === selected || !chosen.includes(player.id))
                .map((player) => <option value={player.id} key={player.id}>{player.label} · {player.games} {player.games === 1 ? "game" : "games"}</option>)}
            </select></label>;
          })}
        </div> : <>
          <div className="field-pair host-lineup-preview">
            {[0, 1].map((team) => <div key={team}><strong>Team {team === 0 ? "A" : "B"}</strong>
              {recommended.slice(team * 2, team * 2 + 2).map((player) => <span key={player.id}><PlayerPortrait avatar={player.avatar} name={player.name} size={24} />{player.label} <small>{player.skill ? `${player.skill}.0` : "Unrated"}</small></span>)}</div>)}
          </div>
          <p className="profile-empty">Players with fewer games go first. Ratings help balance the teams.</p>
        </>}
      <label>Play to<select value={target} onChange={(event) => setTarget(Number(event.target.value) as DoublesSetup["target"])}>
        {targets.map((value) => <option key={value} value={value}>{value} points</option>)}
      </select></label>
      {ready && <p className="profile-empty">
        {lineup.every((player) => player?.canRank) ? "Ranked match · leaderboard points update when the game finishes." : "Casual match · all four players need a PHILSA guest profile to earn points."}
      </p>}
      <button className="button button-primary wide" disabled={!ready || pending}><Play size={17} /> {pending ? "Starting…" : manual ? "Start match" : "Start suggested match"}</button>
    </> : <button type="button" className="button button-primary wide" onClick={() => score(court)}><Play size={17} /> Open scorekeeper</button>}
  </form>;
}

function ClosedCourtScores({ courts, viewScore }: { courts: HostedCourt[]; viewScore: (court: HostedCourt) => void }) {
  return <section className="form-panel session-courts" aria-labelledby="closed-court-scores">
    <h2 id="closed-court-scores"><Pickleball size={22} /> Court scores</h2>
    <ul>{courts.map((court) => <li key={court.index}>
      <div><strong>{court.name}</strong><p className="court-score">{court.status === "Final" ? "Final" : court.score ? "Unfinished" : "No match"}
        {court.score && ` · ${court.score.join("–")}`}</p></div>
      {court.score && <button type="button" className="button button-secondary" onClick={() => viewScore(court)}>
        View score<span className="sr-only"> on {court.name}</span>
      </button>}
    </li>)}</ul>
  </section>;
}

export function HostedPlayDashboard({ id, back, start, score, end }: {
  id: string; back: () => void;
  start: (play: PlaySummary, court: HostedCourt, lineup: RosterPlayer[], target: DoublesSetup["target"]) => Promise<void>;
  score: (play: PlaySummary, court: HostedCourt) => void;
  end: (id: string) => Promise<string>;
}) {
  const [data, setData] = useState<HostedDashboard>();
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [changing, setChanging] = useState<string>();
  const [starting, setStarting] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const next = await hostedRequest<HostedDashboard>(`?session=${encodeURIComponent(id)}`);
      if (request === sequence.current) { setData(next); setError(""); }
    } catch (cause) {
      if (request === sequence.current) setError(cause instanceof Error ? cause.message : "Couldn’t load this open play.");
    }
  }, [id]);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 5000);
    return () => window.clearInterval(timer);
  }, [load]);

  async function checkIn(player: RosterPlayer) {
    setChanging(player.id);
    setActionError("");
    try { await hostedRequest("", { sessionId: id, playerId: player.id, checkedIn: !player.checkedIn }); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "Check-in couldn’t be updated."); }
    finally { await load(); setChanging(undefined); }
  }

  async function startMatch(court: HostedCourt, lineup: RosterPlayer[], target: DoublesSetup["target"]) {
    if (!data) return;
    setStarting(true);
    setActionError("");
    try { await start(data.session, court, lineup, target); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "The match couldn’t start."); await load(); }
    finally { setStarting(false); }
  }

  async function finish() {
    const endedAt = await end(id);
    sequence.current++;
    setData((current) => current && ({
      ...current, session: { ...current.session, endedAt },
      roster: current.roster.map((player) => ({ ...player, playing: false })),
      courts: current.courts.map((court) => court.status === "Live" ? { ...court, status: "Ended" } : court),
    }));
    await load();
  }

  return <section className="screen">
    <header className="screen-heading hosted-heading"><div>
      <p className="section-kicker"><UsersRound size={17} /> HOSTED OPEN PLAY</p>
      <h1>{data?.session.title ?? "Host dashboard"}</h1>
      {data && <p><MapPin size={15} /> {data.session.venue} · {displayDate(data.session.startsAt)} at {jeddahTime(data.session.startsAt)}</p>}
    </div><button type="button" className="button button-secondary" onClick={back}>My hosted sessions</button></header>
    {error && <div className="load-error" role="alert"><span>{error}</span><button className="text-link" type="button" onClick={() => void load()}>Try again</button></div>}
    {actionError && <p className="form-error" role="alert">{actionError}</p>}
    {!data && !error && <p role="status">Loading the host dashboard…</p>}
    {data && <>
      {data.session.endedAt ? <p className="session-ended-note" role="status">Session ended {displayDate(data.session.endedAt)} at {jeddahTime(data.session.endedAt)}.</p>
        : <EndSessionButton end={finish} disabled={starting || Boolean(changing)} />}
      <div className="hosted-summary">
        <div><strong>{data.roster.length}/{data.session.capacity}</strong><span>Registered</span></div>
        <div><strong>{data.roster.filter((player) => player.checkedIn).length}</strong><span>Checked in</span></div>
        <div><strong>{data.games}</strong><span>Completed games</span></div>
      </div>
      <div className="hosted-grid">
        <Roster roster={data.roster} changing={changing} checkIn={data.session.endedAt ? undefined : (player) => void checkIn(player)} />
        {data.session.endedAt ? <ClosedCourtScores courts={data.courts} viewScore={(court) => score(data.session, court)} />
          : <MatchBuilder data={data} pending={starting} start={(court, lineup, target) => void startMatch(court, lineup, target)} score={(court) => score(data.session, court)} />}
      </div>
    </>}
  </section>;
}
