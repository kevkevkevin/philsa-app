"use client";

import { useCallback, useEffect, useId, useState } from "react";
import { Flame, Plus, Trophy } from "lucide-react";
import { playerTeam, type PlayerIndex } from "@/lib/side-out";
import { readTournamentCourt, tournamentCourtNames, tournamentCourtScorer, tournamentFormats, tournamentLineup, type Tournament, type TournamentFeed,
  type TournamentMatch, type TournamentOfficial, type TournamentScoreAction, type TournamentSetup, type TournamentStartAction } from "@/lib/tournaments";
import { Dialog } from "./ui";
import { TournamentBoard, tournamentRequest } from "./tournaments";
import { TournamentSetupForm } from "./tournament-setup";
import { TournamentScorekeeper } from "./tournament-scorekeeper";

const adminPath = "/api/admin/tournaments";
const statusLabel = { draft: "Draft", live: "Live", completed: "Completed", cancelled: "Cancelled" };
type Assignment = { action: "assign-scorer"; court: string; playerId: string | null; previousPlayerId: string | null };
type TournamentAction = TournamentStartAction | TournamentScoreAction | Assignment |
  { action: "create" | "save-draft"; setup: TournamentSetup } | { action: "activate" | "complete" | "cancel" };

function TournamentMatchStart({ tournament, match, pending, submit }: {
  tournament: Tournament; match: TournamentMatch; pending: boolean; submit: (action: TournamentStartAction) => void;
}) {
  const [court, setCourt] = useState(() => tournament.courtScorers?.[0]?.court ?? "Court 1");
  const [server, setServer] = useState<PlayerIndex>(0);
  const [receiver, setReceiver] = useState<PlayerIndex>(2);
  const list = useId();
  const lineup = tournamentLineup(tournament, match);
  const scorer = tournamentCourtScorer(tournament, court.trim().replace(/\s+/g, " "));
  if (!lineup) return null;
  const courts = tournamentCourtNames(tournament);
  return <form className="dialog-stack" onSubmit={(event) => {
    event.preventDefault();
    submit({ action: "start-match", matchId: match.id, matchVersion: match.revision ?? 0, court, server, receiver });
  }}>
    <label>Court name<input value={court} list={list} required maxLength={40} onChange={(event) => setCourt(event.target.value)} /></label>
    <datalist id={list}>{courts.map((name) => <option key={name} value={name} />)}</datalist>
    {scorer && <p>Assigned scorer · {scorer.name}</p>}
    <div className="field-pair">
      <label>First server<select value={server} onChange={(event) => {
        const next = Number(event.target.value) as PlayerIndex;
        setServer(next);
        if (playerTeam(next) === playerTeam(receiver)) setReceiver(playerTeam(next) === 0 ? 2 : 0);
      }}>{lineup.map((name, index) => <option key={name} value={index}>{name}</option>)}</select></label>
      <label>First receiver<select value={receiver} onChange={(event) => setReceiver(Number(event.target.value) as PlayerIndex)}>
        {lineup.map((name, index) => playerTeam(index as PlayerIndex) !== playerTeam(server) ? <option key={name} value={index}>{name}</option> : null)}
      </select></label>
    </div>
    <button className="button button-primary" disabled={pending}>{pending ? "Starting…" : "Start match"}</button>
  </form>;
}

function TournamentCourtScorers({ tournament, pending, submit }: {
  tournament: Tournament; pending: boolean; submit: (assignment: Assignment) => Promise<boolean>;
}) {
  const [court, setCourt] = useState("Court 1");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState("");
  const [options, setOptions] = useState<{ query: string; scorers: TournamentOfficial[]; error?: string }>();
  const [error, setError] = useState("");
  const list = useId();
  const query = search.trim();
  const result = options?.query === query ? options : undefined;
  const courts = tournamentCourtNames(tournament);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      void tournamentRequest<{ scorers: TournamentOfficial[] }>(`${adminPath}?scorers=${encodeURIComponent(query)}`, controller.signal)
        .then(({ scorers }) => { if (!controller.signal.aborted) setOptions({ query, scorers }); })
        .catch((cause) => { if (!controller.signal.aborted) setOptions({ query, scorers: [], error: cause instanceof Error ? cause.message : "Scorers couldn’t be loaded." }); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);

  return <section className="form-panel dialog-stack tournament-court-scorers" aria-label="Court scorers">
    <h3>Court scorers</h3><p>Assign a PHILSA player to umpire each court. They can keep score for every match on that court.</p>
    {!!tournament.courtScorers?.length && <ul className="profile-list">
      {tournament.courtScorers.map(({ court: name, name: scorer, playerId }) => <li key={name}><div><strong>{name}</strong><p>{scorer}</p></div>
        <div className="button-row"><button className="text-link" type="button" disabled={pending} onClick={() => { setCourt(name); setError(""); }}>Change<span className="sr-only"> scorer on {name}</span></button>
          <button className="text-link" type="button" disabled={pending} onClick={() => void submit({ action: "assign-scorer", court: name, playerId: null, previousPlayerId: playerId ?? null })}>Remove<span className="sr-only"> scorer on {name}</span></button></div>
      </li>)}</ul>}
    <form className="dialog-stack" onSubmit={(event) => {
      event.preventDefault();
      try {
        const name = readTournamentCourt(court);
        setError("");
        const previousPlayerId = tournamentCourtScorer(tournament, name)?.playerId ?? null;
        void submit({ action: "assign-scorer", court: name, playerId: selected, previousPlayerId }).then((saved) => { if (saved) setSelected(""); });
      } catch (cause) { setError(cause instanceof Error ? cause.message : "Choose a court."); }
    }}>
      <div className="field-pair">
        <label>Court name<input required maxLength={40} list={list} value={court} onChange={(event) => setCourt(event.target.value)} /></label>
        <label>Find a scorer<input type="search" placeholder="Name or username" maxLength={70} value={search}
          onChange={(event) => { setSearch(event.target.value); setSelected(""); }} /></label>
      </div>
      <datalist id={list}>{courts.map((name) => <option key={name} value={name} />)}</datalist>
      <label>Scorer<select value={selected} required onChange={(event) => setSelected(event.target.value)}>
        <option value="">{!result ? "Loading players…" : result.scorers.length ? "Choose a player" : "No matching players"}</option>
        {result?.scorers.map(({ id, name, username }) => <option key={id} value={id}>{name} (@{username})</option>)}
      </select></label>
      {(error || result?.error) && <p role="alert" className="form-error">{error || result?.error}</p>}
      <button className="button button-soft" disabled={pending || !selected}>Assign scorer</button>
    </form>
  </section>;
}

export function TournamentAdmin() {
  const [selected, setSelected] = useState<string>();
  const [feed, setFeed] = useState<TournamentFeed>();
  const [editing, setEditing] = useState<"new" | "draft">();
  const [matchId, setMatchId] = useState<number>();
  const [confirm, setConfirm] = useState<"complete" | "cancel">();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async (id?: string, signal?: AbortSignal, quiet = false) => {
    try {
      const next = await tournamentRequest<TournamentFeed>(`${adminPath}${id ? `?id=${encodeURIComponent(id)}` : ""}`, signal);
      if (!signal?.aborted) {
        setFeed((current) => current?.tournament && next.tournament?.id === current.tournament.id && next.tournament.version < current.tournament.version ? current : next);
        if (!quiet) setError("");
      }
    } catch (cause) {
      if (!signal?.aborted && !quiet) setError(cause instanceof Error ? cause.message : "The tournament couldn’t be loaded.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => void load(selected, controller.signal), 0);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [load, selected]);

  const event = feed?.tournament;
  const match = event?.matches.find(({ id }) => id === matchId);
  const liveId = event?.status === "live" ? event.id : undefined;
  useEffect(() => {
    if (!liveId || (selected && selected !== liveId)) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => { if (!document.hidden) void load(liveId, controller.signal, true); }, 3500);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [liveId, load, selected]);

  async function mutate(action: TournamentAction) {
    if (pending) return false;
    setPending(true);
    setError("");
    try {
      const { tournament } = await tournamentRequest<{ tournament: Tournament }>(adminPath, undefined, { id: event?.id, version: event?.version, ...action });
      setFeed((current) => current?.tournament?.id === tournament.id && current.tournament.version > tournament.version ? current :
        { tournament, tournaments: [tournament, ...(current?.tournaments.filter(({ id }) => id !== tournament.id) ?? [])] });
      if (action.action === "create") setSelected(tournament.id);
      setEditing(undefined);
      setConfirm(undefined);
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The tournament couldn’t be saved.");
      void load(event?.id, undefined, true);
      return false;
    }
    finally { setPending(false); }
  }

  async function uploadWinnerPhoto(teamId: number, file: File) {
    if (!event) return;
    const id = event.id;
    const response = await fetch(`${adminPath}/winner-photo?id=${encodeURIComponent(id)}&team=${teamId}`, {
      method: "POST", body: file, headers: { "Content-Type": file.type },
    });
    const result = await response.json().catch(() => null) as { photoVersion?: string; version?: number; error?: string } | null;
    if (!response.ok || !result?.photoVersion || result.version === undefined) throw new Error(result?.error || "The winner photo couldn’t be uploaded.");
    const { photoVersion, version } = result;
    setFeed((current) => current?.tournament?.id === id ? { ...current, tournament: { ...current.tournament,
      version: Math.max(current.tournament.version, version), winnerPhotos: { ...current.tournament.winnerPhotos, [teamId]: photoVersion } } } : current);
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
        {(event.status === "draft" || event.status === "live") && <TournamentCourtScorers key={event.id} tournament={event} pending={pending} submit={mutate} />}
        <TournamentBoard key={event.id} tournament={event} canScore={() => true} uploadWinnerPhoto={uploadWinnerPhoto}
          onCourt={(next) => { setError(""); setMatchId(next.id); }} onMatch={(next) => { setError(""); setMatchId(next.id); }} />
      </> : feed ? <p className="profile-empty">Create a tournament to build your first bracket.</p> : !error && <p role="status">Loading tournaments…</p>}

    {match && event && <Dialog key={`${event.id}:${match.id}`} title={match.court || `Match ${match.id}`}
      description={match.teams.map((id) => event.teams.find((team) => team.id === id)?.name).join(" vs ")} scorekeeper={match.status !== "waiting"}
      onClose={() => { if (!pending) { setMatchId(undefined); setError(""); } }}>
      {error && <p role="alert" className="form-error">{error} <button className="text-link" type="button" onClick={() => void load(event.id)}>Refresh</button></p>}
      {match.status === "waiting" ? <TournamentMatchStart tournament={event} match={match} pending={pending} submit={(action) => void mutate(action)} /> :
        <TournamentScorekeeper tournament={event} match={match} canScore pending={pending} submit={mutate} />}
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
