"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Check, MapPin, PencilLine, Play, RotateCcw, Trophy, UsersRound } from "lucide-react";
import { recordMatch } from "@/hooks/use-player-data";
import { matchStatus, type LiveMatch, type LiveMatchAction } from "@/lib/live-matches";
import { pointsPerGame } from "@/lib/leaderboard";
import { xpPerGame } from "@/lib/points-battles";
import { matchScore, readSavedMatch } from "@/lib/matches";
import { sessionCourts, venues, type Session } from "@/lib/play";
import {
  positions, playerTeam, scoreGame, gameWinner, readScoreEntry, readSetup, targets,
  type DoublesSetup, type DoublesState, type PlayerIndex, type Score, type ScoreEntry, type Side, type Team,
} from "@/lib/side-out";
import { Pickleball, PlayerPortrait } from "./player-art";
import { CourtFace } from "./court-board";

type PracticeMatch = {
  id: string; venue: string; court: string; setup: DoublesSetup; rallies: Team[]; ended: boolean; updatedAt: string;
};
const practiceKey = "philsa.practice.v1";
const savedResultsKey = "philsa.saved-results.v1";

function CourtDiagram({ setup, state, avatars, photoUrls }: Pick<LiveMatch, "setup" | "state" | "avatars" | "photoUrls">) {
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
            <PlayerPortrait className="court-avatar" avatar={avatars?.[player]} photoUrl={photoUrls?.[player]} name={name} size={42} />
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

function PracticeSetup({ venue = venues[0].name, court = "Court 1", previous, start }: {
  venue?: string; court?: string; previous?: DoublesSetup;
  start: (setup: DoublesSetup, venue: string, court: string) => void;
}) {
  const [legacy] = useState(() => previous ? null : readSavedMatch());
  const [names, setNames] = useState(() => previous?.players ?? legacy?.players ?? ["", "", "", ""]);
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
    const location = String(data.get("venue")).trim();
    const selectedCourt = String(data.get("court")).trim();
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
    <div className="field-pair">
      <label>Location<input name="venue" defaultValue={legacy?.venue ?? venue} maxLength={120} required /></label>
      <label>Court<input name="court" defaultValue={legacy?.court ?? court} maxLength={40} required /></label>
    </div>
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
    <button className="button button-primary wide"><Play size={17} /> {resume ? "Resume match" : "Start match"}</button>
  </form>;
}

export function ScorePanel({ match, venue, court, editable, canManage = editable, canSave = editable, pending, playerId, action, restart, editScore, startProfile, openProfile }: {
  match: LiveMatch; venue: string; court: string; editable: boolean; canManage?: boolean; canSave?: boolean; pending: boolean; playerId?: string;
  action: (action: LiveMatchAction) => void; restart: () => void; startProfile: () => void; openProfile: () => void;
  editScore?: () => void;
}) {
  const { setup, state } = match;
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [confirmationVersion, setConfirmationVersion] = useState<number>();
  const stage = matchStatus(match);
  const winner = gameWinner(state.score, setup.target);
  const serve = positions(setup, state);
  const server = setup.players[state.server];
  const receiver = setup.players[serve.receiver];
  const shared = !!match.sessionId;
  const battlePending = match.battle?.status === "live";
  const scoreEditable = editable && match.battle?.status !== "settled";
  const confirmsPayout = confirmationVersion === match.version;
  const rally = (team: Team) => action({ action: "rally", id: match.id, winner: team });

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
    {shared ? <CourtFace match={match} rally={scoreEditable && stage === "Live" && !pending ? rally : undefined} /> : <div className="match-board">
      <div className="board-heading"><span className="mini-icon"><MapPin size={20} /></span><div><h2>{court}</h2><p>{venue}</p></div></div>
      <CourtDiagram setup={setup} state={state} avatars={match.avatars} photoUrls={match.photoUrls} />
    </div>}
    <div className="form-panel score-panel">
      <div className="live-score-call" aria-live="polite">
        {stage === "Live" ? <>
          <strong aria-label={`Score call ${serve.call}`}>{serve.call}</strong>
          <span>{server} serves from the {serve.side} to {receiver} · Server {state.turn}</span>
          {state.event === "side-out" && <p className="serve-event">Side-out · Team {serve.serving === 0 ? "A" : "B"} to serve</p>}
          {state.event === "second-server" && <p className="serve-event">Second server</p>}
        </> : <div className="winner"><Trophy size={21} /><strong>{winner === null ? "Match ended" : `Team ${winner === 0 ? "A" : "B"} wins`}</strong></div>}
      </div>
      {!shared && <div className="live-team-score">
        <span>Team A <strong>{state.score[0]}</strong></span><span>Team B <strong>{state.score[1]}</strong></span>
      </div>}
      {match.ranked && stage !== "Ended" && <p className="ranked-match-note">
        <Trophy size={17} /> {stage === "Final"
          ? `+${xpPerGame} XP per player · ranked rating ±${pointsPerGame}`
          : "Ranked match"}
      </p>}
      {match.battle && <p className="battle-pot"><Trophy size={17} /> {match.battle.status === "cancelled" ? "Battle stakes returned" : match.battle.status === "settled"
        ? `${match.battle.stake * 2} Battle Points paid to each winner` : `${match.battle.stake * 4} Battle Points held${stage === "Final" ? " · Awaiting confirmation" : ""}`}</p>}
      {canSave && stage === "Final" && <button type="button" className="button button-soft wide" disabled={pending || saving} onClick={saved ? openProfile : () => void save()}>
        {saved ? <Check size={17} /> : <Trophy size={17} />} {saved ? "Saved · View match history" : saving ? "Saving…" : "Save to match history"}
      </button>}
      {editable && <div className="dialog-stack">
        {scoreEditable && stage === "Live" && <>{shared && <p className="scorekeeper-tip">Double-tap a team’s score or use a rally button.</p>}<div className="field-pair rally-actions">
          {([0, 1] as const).map((team) => <button key={team} type="button" className={`button ${team === serve.serving ? "button-primary" : "button-secondary"}`}
            disabled={pending || saving} onClick={() => rally(team)}>Team {team === 0 ? "A" : "B"} won rally</button>)}
        </div></>}
        {battlePending && stage === "Final" && <div className="dialog-stack">
          {confirmsPayout && <p>Confirm the final score to pay Team {winner === 0 ? "A" : "B"}. The score locks when the points are paid.</p>}
          <button type="button" className="button button-primary" disabled={pending || saving}
            onClick={() => confirmsPayout ? action({ action: "settle-battle", id: match.id }) : setConfirmationVersion(match.version)}>
            {confirmsPayout ? "Confirm payout" : "Confirm battle result"}
          </button>
        </div>}
        <div className="button-row">
          {scoreEditable && editScore && !match.ended && <button className="button button-soft" type="button" disabled={pending || saving}
            onClick={editScore}><PencilLine size={16} /> Enter score</button>}
          {scoreEditable && !match.ended && <button className="button button-secondary" type="button" disabled={(!match.rallyCount && !match.lastChange) || (!shared && saved) || pending || saving}
            onClick={() => action({ action: "undo", id: match.id })}><RotateCcw size={16} /> {match.lastChange === "manual-score" ? "Undo score edit" : "Undo rally"}</button>}
          {canManage && (stage === "Live" || battlePending ? <button className="button button-secondary" type="button" disabled={pending || saving}
            onClick={() => confirmEnd ? action({ action: "end", id: match.id }) : setConfirmEnd(true)}>{battlePending
              ? confirmEnd ? "Confirm refund" : "End and refund battle" : confirmEnd ? "Confirm end match" : "End match"}</button>
            : <button className="button button-secondary" type="button" disabled={pending || saving} onClick={restart}>New match</button>)}
        </div>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </div>
  </div>;
}

export function ManualScoreForm({ match, pending, save, close, note }: {
  match: LiveMatch; pending: boolean; save: (entry: ScoreEntry, version: number) => void; close: () => void;
  note?: string;
}) {
  const draft = () => ({ a: String(match.state.score[0]), b: String(match.state.score[1]), server: match.state.server, turn: match.state.turn, version: match.version });
  const [initial, setInitial] = useState(draft);
  const [error, setError] = useState("");
  const stale = initial.version !== match.version;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (stale || pending) return;
    setError("");
    try {
      const data = new FormData(event.currentTarget);
      const score = [Number(data.get("score-a")), Number(data.get("score-b"))];
      save(readScoreEntry({ score, server: Number(data.get("server")), turn: Number(data.get("turn")) }, match.setup.target), initial.version);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the score."); }
  }

  return <form key={initial.version} className="form-panel dialog-stack manual-score-form" onSubmit={submit}>
    <h3>Enter score</h3>
    <p>{note ?? `Games go to ${match.setup.target}, win by two. Entering a winning score finishes the game.`}</p>
    <div className="field-pair">
      <label>Team A points<input name="score-a" type="number" inputMode="numeric" min={0} max={9999} defaultValue={initial.a} required /></label>
      <label>Team B points<input name="score-b" type="number" inputMode="numeric" min={0} max={9999} defaultValue={initial.b} required /></label>
    </div>
    <div className="field-pair">
      <label>Serving player<select name="server" defaultValue={initial.server}>
        {match.setup.players.map((name, index) => <option value={index} key={index}>{name}</option>)}
      </select></label>
      <label>Server number<select name="turn" defaultValue={initial.turn}>
        <option value={1}>First server (1)</option><option value={2}>Second server (2)</option>
      </select></label>
    </div>
    {error && <p role="alert" className="form-error">{error}</p>}
    {stale && <p role="status">The score changed while you were editing. <button type="button" className="text-link"
      onClick={() => { setInitial(draft()); setError(""); }}>Use latest score</button></p>}
    <div className="button-row">
      <button className="button button-primary" disabled={pending || stale}>{pending ? "Saving…" : "Save score"}</button>
      <button className="button button-secondary" type="button" onClick={close} disabled={pending}>Cancel</button>
    </div>
  </form>;
}

export function HostedMatch({ session, courtIndex, match, assignedScorer, change, playerId, setUp, startProfile, openProfile }: {
  session: Session; courtIndex: number; match?: LiveMatch; assignedScorer: boolean; change: (action: LiveMatchAction, version?: number) => Promise<unknown>;
  playerId?: string; setUp: () => void; startProfile: () => void; openProfile: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [editingMatch, setEditingMatch] = useState<string>();
  const canManage = session.owned && !session.endedAt;
  const editable = !session.endedAt && (canManage || assignedScorer);
  const editing = editable && match && !match.ended && match.battle?.status !== "settled" && editingMatch === match.id;

  async function mutate(action: LiveMatchAction, version?: number) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await change(action, version);
      if (action.action === "set-score") setEditingMatch(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The match couldn’t be updated.");
    } finally { setPending(false); }
  }

  return <div className="dialog-stack">
    {editing ? <ManualScoreForm match={match} pending={pending} close={() => { setEditingMatch(undefined); setError(""); }}
      save={(entry, version) => void mutate({ action: "set-score", id: match.id, entry }, version)} />
      : match ?
      <ScorePanel match={match} venue={session.venue} court={sessionCourts(session)[courtIndex]} editable={editable} canManage={canManage} canSave={session.owned}
        pending={pending} playerId={playerId} action={(action) => void mutate(action)} restart={setUp} editScore={() => { setEditingMatch(match.id); setError(""); }}
        startProfile={startProfile} openProfile={openProfile} />
      : canManage ? <button className="button button-primary wide" type="button" onClick={setUp}><Play size={17} /> Start match from roster</button>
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
      : <PracticeSetup previous={practice?.setup} venue={practice?.venue} court={practice?.court} start={(setup, venue, court) => {
        setPractice({ id: crypto.randomUUID(), venue, court, setup, rallies: [], ended: false, updatedAt: new Date().toISOString() });
        setNewMatch(false);
      }} />}
  </section>;
}
