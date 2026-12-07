"use client";

import { useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { Flame, Plus, Trophy } from "lucide-react";
import { gameWinner, targets, type Score } from "@/lib/side-out";
import { maxTournamentPairs, tournamentFormats, type Tournament, type TournamentEntrant, type TournamentFeed,
  type TournamentMatch, type TournamentPlayer, type TournamentSetup, type TournamentTeam } from "@/lib/tournaments";
import { Dialog } from "./ui";
import { TournamentBoard, tournamentRequest } from "./tournaments";

const adminPath = "/api/admin/tournaments";
const blankPair = (id: number): TournamentTeam => ({ id, name: "", players: [{ name: "", club: "" }, { name: "", club: "" }] });
const statusLabel = { draft: "Draft", live: "Live", completed: "Completed", cancelled: "Cancelled" };
type MatchAction = { action: "start-match"; matchId: number; court: string }
  | { action: "save-score" | "finish-match"; matchId: number; score: Score };
type TournamentAction = MatchAction | { action: "create" | "save-draft"; setup: TournamentSetup } | { action: "activate" | "complete" | "cancel" };

function PlayerFields({ player, label, change }: { player: TournamentPlayer; label: string; change: (player: TournamentPlayer) => void }) {
  const list = useId();
  const [searching, setSearching] = useState(false);
  const [options, setOptions] = useState<TournamentEntrant[]>([]);
  const name = player.name.trim();
  useEffect(() => {
    if (!searching || name.length < 2 || name.includes("(@")) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void tournamentRequest<{ players: TournamentEntrant[] }>(`${adminPath}?players=${encodeURIComponent(name)}`, controller.signal)
        .then(({ players }) => { if (!controller.signal.aborted) setOptions(players); }).catch(() => {});
    }, 220);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [searching, name]);

  return <div className="field-pair">
    <label>{label}<input required placeholder="Search or enter a name" maxLength={70} value={player.name} list={list}
      onChange={(event) => {
        const value = event.target.value;
        const selected = options.find((option) => `${option.name} (@${option.username})` === value);
        setSearching(!selected);
        change({ name: value, club: selected ? selected.club : player.club });
      }} /></label>
    <datalist id={list}>{options.map((option) => <option key={option.username} value={`${option.name} (@${option.username})`}>{option.club}</option>)}</datalist>
    <label>Club <small>Optional</small><input maxLength={70} value={player.club} onChange={(event) => change({ ...player, club: event.target.value })} /></label>
  </div>;
}

function TournamentSetupForm({ initial, pending, cancel, save }: {
  initial?: Tournament; pending: boolean; cancel: () => void; save: (setup: TournamentSetup) => void;
}) {
  const [setup, setSetup] = useState<TournamentSetup>(() => initial ?? { title: "", venue: "", format: "single-elimination", target: 11, teams: [blankPair(1), blankPair(2)] });
  function updatePair(pair: TournamentTeam) {
    setSetup((draft) => ({ ...draft, teams: draft.teams.map((team) => team.id === pair.id ? pair : team) }));
  }

  return <form className="form-panel dialog-stack tournament-setup" onSubmit={(event: FormEvent) => { event.preventDefault(); save(setup); }}>
    <h2>{initial ? "Edit tournament draft" : "Set up a tournament"}</h2>
    <div className="field-pair"><label>Tournament name<input required maxLength={80} value={setup.title} onChange={(event) => setSetup({ ...setup, title: event.target.value })} /></label>
      <label>Venue<input required maxLength={120} value={setup.venue} onChange={(event) => setSetup({ ...setup, venue: event.target.value })} /></label></div>
    <div className="field-pair"><label>Format<select value={setup.format} onChange={(event) => setSetup({ ...setup, format: event.target.value as TournamentSetup["format"] })}>
      {Object.entries(tournamentFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select></label><label>Play to<select value={setup.target} onChange={(event) => setSetup({ ...setup, target: Number(event.target.value) as TournamentSetup["target"] })}>
      {targets.map((target) => <option key={target} value={target}>{target} points</option>)}
    </select></label></div>
    <p className="profile-empty">{setup.format === "round-robin" ? "Every pair plays every other pair once." : "Pairs are seeded in roster order. The winner of each match advances."} Doubles games are win by two.</p>
    {setup.teams.map((pair, index) => <fieldset className="dialog-stack tournament-setup-pair" key={pair.id}>
      <legend>{setup.format === "single-elimination" ? "Seed" : "Pair"} {index + 1}</legend>
      <label>Pair name <small>Optional</small><input maxLength={60} value={pair.name} placeholder={`Pair ${index + 1}`} onChange={(event) => updatePair({ ...pair, name: event.target.value })} /></label>
      {pair.players.map((player, side) => <PlayerFields key={side} player={player} label={`Player ${side + 1}`} change={(next) => {
        const players: TournamentTeam["players"] = [...pair.players];
        players[side] = next;
        updatePair({ ...pair, players });
      }} />)}
      {setup.teams.length > 2 && <button className="text-link" type="button" onClick={() => setSetup({ ...setup, teams: setup.teams.filter(({ id }) => id !== pair.id) })}>Remove pair {index + 1}</button>}
    </fieldset>)}
    <div className="button-row">
      <button type="button" className="button button-soft" disabled={pending || setup.teams.length >= maxTournamentPairs}
        onClick={() => setSetup({ ...setup, teams: [...setup.teams, blankPair(Math.max(...setup.teams.map(({ id }) => id)) + 1)] })}><Plus size={16} /> Add pair</button>
      <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : initial ? "Save changes" : "Save draft"}</button>
      <button type="button" className="button button-secondary" disabled={pending} onClick={cancel}>Cancel</button>
    </div>
  </form>;
}

function MatchEditor({ tournament, match, saving, submit }: {
  tournament: Tournament; match: TournamentMatch; saving: boolean; submit: (action: MatchAction) => void;
}) {
  const [court, setCourt] = useState("Court 1");
  const [score, setScore] = useState<[string, string]>(() => match.score.map(String) as [string, string]);
  const [confirming, setConfirming] = useState(false);
  const names = match.teams.map((id) => tournament.teams.find((team) => team.id === id)?.name ?? "TBD");
  if (match.status === "waiting") return <form className="dialog-stack" onSubmit={(event) => { event.preventDefault(); submit({ action: "start-match", matchId: match.id, court }); }}>
    <label>Court name<input value={court} required maxLength={40} onChange={(event) => setCourt(event.target.value)} /></label>
    <button className="button button-primary" disabled={saving}>{saving ? "Starting…" : "Start match"}</button>
  </form>;

  const valid = score.every((point) => /^\d{1,3}$/.test(point));
  const values: Score = [Number(score[0]), Number(score[1])];
  const won = valid && gameWinner(values, tournament.target) !== null;
  const send = (action: "save-score" | "finish-match") => submit({ action, matchId: match.id, score: values });
  return <form className="dialog-stack" onSubmit={(event) => { event.preventDefault(); send(confirming ? "finish-match" : "save-score"); }}>
    <p>Game to {tournament.target}, win by two.</p>
    <div className="field-pair">{names.map((name, side) => <div className="tournament-score-input" key={side}><label>{name} score<input type="number" min={0} max={999} required value={score[side]}
      onChange={(event) => { const next: [string, string] = [...score]; next[side] = event.target.value; setScore(next); }} /></label>
      <button type="button" className="button button-soft" aria-label={`Add one point to ${name}`} disabled={saving || !valid || won || confirming || values[side] === 999}
        onClick={() => { const next: Score = [...values]; next[side]++; submit({ action: "save-score", matchId: match.id, score: next }); }}>+1</button></div>)}</div>
    {confirming && <p>Confirm {score[0]}–{score[1]} as the final result.</p>}
    <div className="button-row">
      <button className="button button-primary" disabled={saving || !valid || (confirming && !won)}>{saving ? "Saving…" : confirming ? "Confirm final score" : "Save live score"}</button>
      <button type="button" className="button button-secondary" disabled={saving || (!won && !confirming)} onClick={() => setConfirming(!confirming)}>{confirming ? "Back" : "Finish match"}</button>
    </div>
  </form>;
}

export function TournamentAdmin() {
  const [selected, setSelected] = useState<string>();
  const [feed, setFeed] = useState<TournamentFeed>();
  const [editing, setEditing] = useState<"new" | "draft">();
  const [matchId, setMatchId] = useState<number>();
  const [confirm, setConfirm] = useState<"complete" | "cancel">();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (id?: string, signal?: AbortSignal) => {
    try {
      const next = await tournamentRequest<TournamentFeed>(`${adminPath}${id ? `?id=${encodeURIComponent(id)}` : ""}`, signal);
      if (!signal?.aborted) { setFeed(next); setError(""); }
    } catch (cause) {
      if (!signal?.aborted) setError(cause instanceof Error ? cause.message : "The tournament couldn’t be loaded.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(selected, controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, selected]);

  const event = feed?.tournament;
  const match = event?.matches.find(({ id }) => id === matchId);
  async function mutate(action: TournamentAction) {
    setPending(true);
    setError("");
    try {
      const { tournament } = await tournamentRequest<{ tournament: Tournament }>(adminPath, undefined, { id: event?.id, version: event?.version, ...action });
      setFeed((current) => ({ tournament, tournaments: [tournament, ...(current?.tournaments.filter(({ id }) => id !== tournament.id) ?? [])] }));
      if (action.action === "create") setSelected(tournament.id);
      if (action.action === "finish-match") setMatchId(undefined);
      setEditing(undefined);
      setConfirm(undefined);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The tournament couldn’t be saved."); }
    finally { setPending(false); }
  }

  return <div className="tournament-admin dialog-stack">
    <div className="tournament-admin-actions">
      {!!feed?.tournaments.length && <label>Tournament<select disabled={pending} value={event?.id ?? ""} onChange={(change) => {
        setEditing(undefined); setMatchId(undefined); setError(""); setSelected(change.target.value);
      }}>{feed.tournaments.map((item) => <option key={item.id} value={item.id}>{item.title} · {statusLabel[item.status]}</option>)}</select></label>}
      <button className="button button-primary" disabled={pending} onClick={() => { setEditing("new"); setError(""); }}><Plus size={17} /> New tournament</button>
    </div>
    {error && !match && !confirm && <div className="load-error" role="alert"><span>{error}</span><button type="button" className="text-link" onClick={() => void load(event?.id)}>Refresh</button></div>}
    {editing ? <TournamentSetupForm key={`${editing}:${event?.id ?? ""}`} initial={editing === "draft" ? event ?? undefined : undefined} pending={pending}
      cancel={() => { setEditing(undefined); setError(""); }} save={(setup) => void mutate({ action: editing === "new" ? "create" : "save-draft", setup })} />
      : event ? <>
        <header className="tournament-heading"><div><span className="tournament-match-status">{statusLabel[event.status]}</span><h2>{event.title}</h2><p>{event.venue}</p></div>
          <p>{tournamentFormats[event.format]} · {event.teams.length} pairs · to {event.target}</p></header>
        <div className="button-row">
          {event.status === "draft" && <>
            <button type="button" className="button button-primary" disabled={pending} onClick={() => void mutate({ action: "activate" })}><Flame size={17} /> Activate tournament</button>
            <button type="button" className="button button-secondary" disabled={pending} onClick={() => setEditing("draft")}>Edit draft</button>
          </>}
          {event.status === "live" && <button type="button" className="button button-primary" onClick={() => setConfirm("complete")}
            disabled={pending || event.matches.some(({ status }) => status !== "final" && status !== "bye")}><Trophy size={17} /> Publish final results</button>}
          {(event.status === "live" || event.status === "draft") && <button type="button" className="button button-secondary" disabled={pending} onClick={() => setConfirm("cancel")}>Cancel tournament</button>}
        </div>
        <TournamentBoard key={event.id} tournament={event} onMatch={(next) => { setError(""); setMatchId(next.id); }} />
      </> : feed ? <p className="profile-empty">Create a tournament to build your first bracket.</p> : !error && <p role="status">Loading tournaments…</p>}

    {match && event && <Dialog title={`Match ${match.id}`} description={match.teams.map((id) => event.teams.find((team) => team.id === id)?.name).join(" vs ")}
      onClose={() => { if (!pending) { setMatchId(undefined); setError(""); } }}>
      {error && <p role="alert" className="form-error">{error} <button className="text-link" type="button" onClick={() => void load(event.id)}>Refresh</button></p>}
      {match.status === "waiting" || match.status === "live" ? <MatchEditor key={`${match.id}:${event.version}`} tournament={event} match={match} saving={pending} submit={(action) => void mutate(action)} />
        : <p>Match finished {match.score[0]}–{match.score[1]}.</p>}
    </Dialog>}
    {confirm && <Dialog title={confirm === "complete" ? "Publish final results" : "Cancel tournament"}
      description={confirm === "complete" ? `End ${event?.title} and publish the champions and match results.` : `Cancel ${event?.title} and remove it from the public tournament page.`}
      onClose={() => { if (!pending) { setConfirm(undefined); setError(""); } }}>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="button-row"><button type="button" className="button button-secondary" disabled={pending} onClick={() => setConfirm(undefined)}>Go back</button>
        <button type="button" className={`button ${confirm === "complete" ? "button-primary" : "button-danger"}`} disabled={pending} onClick={() => void mutate({ action: confirm })}>
          {pending ? "Saving…" : confirm === "complete" ? "Publish results" : "Confirm cancellation"}</button></div>
    </Dialog>}
  </div>;
}
