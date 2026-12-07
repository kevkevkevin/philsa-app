"use client";

import { useCallback, useEffect, useState } from "react";
import { Flame, Plus, Trophy } from "lucide-react";
import { gameWinner, type Score } from "@/lib/side-out";
import { tournamentFormats, type Tournament, type TournamentFeed, type TournamentMatch, type TournamentSetup } from "@/lib/tournaments";
import { Dialog } from "./ui";
import { TournamentBoard, tournamentRequest } from "./tournaments";
import { TournamentSetupForm } from "./tournament-setup";

const adminPath = "/api/admin/tournaments";
const statusLabel = { draft: "Draft", live: "Live", completed: "Completed", cancelled: "Cancelled" };
type MatchAction = { action: "start-match"; matchId: number; court: string }
  | { action: "save-score" | "finish-match"; matchId: number; score: Score };
type TournamentAction = MatchAction | { action: "create" | "save-draft"; setup: TournamentSetup } | { action: "activate" | "complete" | "cancel" };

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
          <p>{tournamentFormats[event.format]} · {event.entries?.mode === "clubs" ? `${event.entries.groups.length} clubs · ` : ""}{event.teams.length} pairs · to {event.target}</p></header>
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
