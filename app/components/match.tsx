"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, MapPin, Play, RotateCcw, Trophy, UsersRound } from "lucide-react";
import { recordMatch } from "@/hooks/use-player-data";
import { matchStatus, type LiveMatch, type LiveMatchAction } from "@/lib/live-matches";
import { pointsPerGame } from "@/lib/leaderboard";
import { matchScore, readSavedMatch } from "@/lib/matches";
import { sessionCourts, venues, type Session } from "@/lib/play";
import {
  positions, playerTeam, scoreGame, gameWinner, readSetup, targets,
  type DoublesSetup, type DoublesState, type PlayerIndex, type Score, type Side, type Team,
} from "@/lib/side-out";
import { Pickleball, PlayerPortrait } from "./player-art";

type PracticeMatch = {
  id: string; venue: string; court: string; setup: DoublesSetup; rallies: Team[]; ended: boolean; updatedAt: string;
};
const practiceKey = "philsa.practice.v1";
const savedResultsKey = "philsa.saved-results.v1";

function CourtDiagram({ setup, state, avatars }: { setup: DoublesSetup; state: DoublesState; avatars?: LiveMatch["avatars"] }) {
  const { lanes, receiver } = positions(setup, state);
  return <div className="court-visual">
    <div className="court-teams"><span><i /> Team A</span><span><i /> Team B</span></div>
    <div className="court-diagram" role="group" aria-label="Current doubles positions">
      <div className="court-net" aria-hidden="true" />
      {lanes.map(({ team, side, player }) => {
        const role = player === state.server ? "Server" : player === receiver ? "Receiver" : null;
        const name = setup.players[player];
        return <div key={`${team}-${side}`} className={`court-lane ${team === 0 ? "team-a" : "team-b"}`} role="group"
          aria-label={`Team ${team === 0 ? "A" : "B"} ${side} court`}>
          <span className="court-lane-label" aria-hidden="true">{side} court</span>
          <div className="court-player">
            <PlayerPortrait className="court-avatar" avatar={avatars?.[player]} name={name} size={42} />
            <strong title={name}>{name}</strong>
          </div>
          <span className={`court-role ${role?.toLowerCase() ?? ""}`} aria-hidden={!role}>
            {role === "Server" && <Pickleball size={15} />}{role}
          </span>
        </div>;
      })}
    </div>
  </div>;
}

function SetupForm({ session, courtIndex = 0, venue = venues[0].name, court = "Court 1", previous, pending, start }: {
  session?: Session; courtIndex?: number; venue?: string; court?: string; previous?: DoublesSetup;
  pending: boolean; start: (setup: DoublesSetup, venue: string, court: string) => void;
}) {
  const [legacy] = useState(() => previous ? null : readSavedMatch(session?.id, courtIndex));
  const [names, setNames] = useState(() => previous?.players ?? legacy?.players ?? Array.from({ length: 4 }, (_, index) => session?.players[courtIndex * 4 + index] ?? ""));
  const [server, setServer] = useState<PlayerIndex>(() => previous?.start.server ?? (legacy?.server as PlayerIndex | undefined) ?? 0);
  const [receiver, setReceiver] = useState<PlayerIndex>(() => previous?.start.receiver ?? (legacy?.receiver as PlayerIndex | undefined) ?? 2);
  const [target, setTarget] = useState<DoublesSetup["target"]>(() => previous?.target ?? targets.find((value) => value === legacy?.target) ?? 11);
  const [resume, setResume] = useState(Boolean(legacy?.points.length));
  const [turn, setTurn] = useState("");
  const [side, setSide] = useState("");
  const [error, setError] = useState("");
  const initialScore = legacy ? matchScore(legacy.points) as Score : [0, 0] as Score;
  const receiverChoices: PlayerIndex[] = server < 2 ? [2, 3] : [0, 1];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const location = session?.venue || String(data.get("venue")).trim();
    const selectedCourt = session ? sessionCourts(session)[courtIndex] : String(data.get("court")).trim();
    setError("");
    try {
      if (!location || !selectedCourt) throw new Error("Enter a venue and court.");
      const setup = readSetup({ players: names, target, start: {
        server, receiver, score: resume ? initialScore : [0, 0],
        turn: resume ? Number(turn) : 2, side: resume ? side as Side : "right",
      } });
      start(setup, location, selectedCourt);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Check the match details.");
    }
  }

  return <form className="form-panel dialog-stack" onSubmit={submit}>
    <h2><UsersRound size={20} /> Match lineup</h2>
    {!session && <div className="field-pair">
      <label>Location<input name="venue" defaultValue={legacy?.venue ?? venue} maxLength={120} required /></label>
      <label>Court<input name="court" defaultValue={legacy?.court ?? court} maxLength={40} required /></label>
    </div>}
    {legacy?.points.length ? <label className="resume-score">
      <input type="checkbox" checked={resume} onChange={(event) => setResume(event.target.checked)} />
      Resume the saved device score of {initialScore.join("–")}
    </label> : null}
    <div className="teams-fields">
      {([0, 1] as const).map((team) => <fieldset key={team}>
        <legend>Team {team === 0 ? "A" : "B"}</legend>
        {[0, 1].map((position) => {
          const index = 2 * team + position;
          return <input key={index} aria-label={`Team ${team === 0 ? "A" : "B"} player ${position + 1}`} value={names[index]} maxLength={40}
            onChange={(event) => setNames((current) => current.map((name, i) => i === index ? event.target.value : name))} placeholder={`Player ${position + 1}`} required />;
        })}
      </fieldset>)}
    </div>
    <div className="field-pair">
      <label>{resume ? "Current server" : "First server"}<select value={server} onChange={(event) => {
        const next = Number(event.target.value) as PlayerIndex;
        setServer(next);
        if (playerTeam(next) === playerTeam(receiver)) setReceiver(next < 2 ? 2 : 0);
      }}>{names.map((name, index) => <option key={index} value={index}>{name || `Team ${index < 2 ? "A" : "B"} · Player ${index % 2 + 1}`}</option>)}</select></label>
      <label>{resume ? "Current receiver" : "First receiver"}<select value={receiver} onChange={(event) => setReceiver(Number(event.target.value) as PlayerIndex)}>
        {receiverChoices.map((index) => <option key={index} value={index}>{names[index] || `Team ${index < 2 ? "A" : "B"} · Player ${index % 2 + 1}`}</option>)}</select></label>
    </div>
    {resume && <div className="field-pair">
      <label>Server number<select value={turn} onChange={(event) => setTurn(event.target.value)} required>
        <option value="">Choose a server</option><option value="1">First server</option><option value="2">Second server</option>
      </select></label>
      <label>Serving side<select value={side} onChange={(event) => setSide(event.target.value)} required>
        <option value="">Choose a side</option><option value="right">Right</option><option value="left">Left</option>
      </select></label>
    </div>}
    <label>Play to<select value={target} onChange={(event) => setTarget(Number(event.target.value) as DoublesSetup["target"])}>
      {targets.map((value) => <option key={value} value={value}>{value} points</option>)}
    </select></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="button button-primary wide" disabled={pending}><Play size={17} /> {pending ? "Starting…" : resume ? "Resume match" : "Start match"}</button>
  </form>;
}

export function ScorePanel({ match, venue, court, editable, canSave = editable, pending, playerId, action, restart, startProfile, openProfile }: {
  match: LiveMatch; venue: string; court: string; editable: boolean; canSave?: boolean; pending: boolean; playerId?: string;
  action: (action: LiveMatchAction) => void; restart: () => void; startProfile: () => void; openProfile: () => void;
}) {
  const { setup, state } = match;
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const stage = matchStatus(match);
  const winner = gameWinner(state.score, setup.target);
  const serve = positions(setup, state);
  const server = setup.players[state.server];
  const receiver = setup.players[serve.receiver];

  useEffect(() => {
    try { setSaved(localStorage.getItem(`${savedResultsKey}:${playerId}:${match.id}`) === match.updatedAt); }
    catch { setSaved(false); }
    setConfirmEnd(false);
  }, [match.id, match.updatedAt, playerId]);

  async function save() {
    if (!playerId) { startProfile(); return; }
    setSaving(true);
    setError("");
    try {
      await recordMatch({ id: match.id, session_id: match.sessionId || null, venue, court,
        team_a: [setup.players[0], setup.players[1]], team_b: [setup.players[2], setup.players[3]],
        score_a: state.score[0], score_b: state.score[1], target: setup.target,
        first_server: setup.players[setup.start.server], first_receiver: setup.players[setup.start.receiver],
        played_at: match.updatedAt });
      setSaved(true);
      try { localStorage.setItem(`${savedResultsKey}:${playerId}:${match.id}`, match.updatedAt); } catch { /* Storage is optional. */ }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The result could not be saved."); }
    finally { setSaving(false); }
  }

  return <div className="live-score-panel">
    <div className="match-board">
      <div className="board-heading"><span className="mini-icon"><MapPin size={20} /></span><div><h2>{court}</h2><p>{venue}</p></div></div>
      <CourtDiagram setup={setup} state={state} avatars={match.avatars} />
    </div>
    <div className="form-panel score-panel">
      <div className="live-score-call" aria-live="polite">
        {stage === "Live" ? <>
          <strong aria-label={`Score call ${serve.call}`}>{serve.call}</strong>
          <span>{server} serves from the {serve.side} to {receiver} · Server {state.turn}</span>
          {state.event === "side-out" && <p className="serve-event">Side-out · Team {serve.serving === 0 ? "A" : "B"} to serve</p>}
          {state.event === "second-server" && <p className="serve-event">Second server</p>}
        </> : <div className="winner"><Trophy size={21} /><strong>{winner === null ? "Match ended" : `Team ${winner === 0 ? "A" : "B"} wins`}</strong></div>}
      </div>
      <div className="live-team-score">
        <span>Team A <strong>{state.score[0]}</strong></span><span>Team B <strong>{state.score[1]}</strong></span>
      </div>
      {match.ranked && stage !== "Ended" && <p className="ranked-match-note">
        <Trophy size={17} /> {stage === "Final"
          ? `+${pointsPerGame} for each winner · −${pointsPerGame} for each opponent`
          : "Ranked match"}
      </p>}
      {canSave && stage === "Final" && <button type="button" className="button button-soft wide" disabled={pending || saving} onClick={saved ? openProfile : () => void save()}>
        {saved ? <Check size={17} /> : <Trophy size={17} />} {saved ? "Saved · View match history" : saving ? "Saving…" : "Save to match history"}
      </button>}
      {editable && <div className="dialog-stack">
        {stage === "Live" && <div className="field-pair rally-actions">
          {([0, 1] as const).map((team) => <button key={team} type="button" className={`button ${team === serve.serving ? "button-primary" : "button-secondary"}`}
            disabled={pending || saving} onClick={() => action({ action: "rally", id: match.id, winner: team })}>Team {team === 0 ? "A" : "B"} won rally</button>)}
        </div>}
        <div className="button-row">
          {!match.ended && <button className="button button-secondary" type="button" disabled={!match.rallyCount || saved || pending || saving}
            onClick={() => action({ action: "undo", id: match.id })}><RotateCcw size={16} /> Undo rally</button>}
          {stage === "Live" ? <button className="button button-secondary" type="button" disabled={pending || saving}
            onClick={() => confirmEnd ? action({ action: "end", id: match.id }) : setConfirmEnd(true)}>{confirmEnd ? "Confirm end match" : "End match"}</button>
            : <button className="button button-secondary" type="button" disabled={pending || saving} onClick={restart}>New match</button>}
        </div>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </div>;
}

export function HostedMatch({ session, courtIndex, match, change, playerId, startProfile, openProfile }: {
  session: Session; courtIndex: number; match?: LiveMatch; change: (action: LiveMatchAction) => Promise<unknown>;
  playerId?: string; startProfile: () => void; openProfile: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [newMatch, setNewMatch] = useState(false);
  const editable = session.owned && !session.endedAt;

  async function mutate(action: LiveMatchAction) {
    setPending(true);
    setError("");
    try {
      await change(action);
      if (action.action === "start") setNewMatch(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The match couldn’t be updated.");
    } finally { setPending(false); }
  }

  return <div className="dialog-stack">
    {match && (!newMatch || !editable) ?
      <ScorePanel match={match} venue={session.venue} court={sessionCourts(session)[courtIndex]} editable={editable} canSave={session.owned}
        pending={pending} playerId={playerId} action={(action) => void mutate(action)} restart={() => setNewMatch(true)}
        startProfile={startProfile} openProfile={openProfile} />
      : editable ? <SetupForm session={session} courtIndex={courtIndex} previous={match?.setup} pending={pending}
        start={(setup) => void mutate({ action: "start", id: crypto.randomUUID(), setup })} />
        : <p>{session.endedAt ? "This session has ended." : "This court is waiting for the host to start a match."}</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </div>;
}

export function PracticeScorekeeper({ back, playerId, startProfile, openProfile }: {
  back: () => void; playerId?: string; startProfile: () => void; openProfile: () => void;
}) {
  const [practice, setPractice] = useState<PracticeMatch | null>(null);
  const [ready, setReady] = useState(false);
  const [newMatch, setNewMatch] = useState(false);
  useEffect(() => {
    try { setPractice(JSON.parse(localStorage.getItem(practiceKey) || "null") as PracticeMatch | null); } catch { /* Storage is optional. */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready) return;
    try { localStorage.setItem(practiceKey, JSON.stringify(practice)); } catch { /* Storage is optional. */ }
  }, [practice, ready]);

  const match: LiveMatch | null = practice ? { ...practice, sessionId: "", courtIndex: 0, version: 1,
    state: scoreGame(practice.setup, practice.rallies), rallyCount: practice.rallies.length } : null;
  return <section className="screen">
    <header className="screen-heading practice-heading"><div><h1>Practice scorekeeper</h1><p>Score a doubles match on this device.</p></div>
      <button className="button button-secondary" type="button" onClick={back}>Live scores</button></header>
    {practice && match && !newMatch ? <ScorePanel match={match} venue={practice.venue} court={practice.court} editable pending={false}
      playerId={playerId} action={(action) => {
        setPractice((current) => {
          if (!current) return current;
          const updatedAt = new Date().toISOString();
          if (action.action === "rally") return { ...current, rallies: [...current.rallies, action.winner], updatedAt };
          if (action.action === "undo") return { ...current, rallies: current.rallies.slice(0, -1), updatedAt };
          if (action.action === "end") return { ...current, ended: true, updatedAt };
          return current;
        });
      }} restart={() => setNewMatch(true)} startProfile={startProfile} openProfile={openProfile} />
      : <SetupForm previous={practice?.setup} venue={practice?.venue} court={practice?.court} pending={false} start={(setup, venue, court) => {
        setPractice({ id: crypto.randomUUID(), venue, court, setup, rallies: [], ended: false, updatedAt: new Date().toISOString() });
        setNewMatch(false);
      }} />}
  </section>;
}
