"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, GitFork, Plus, Shield, UsersRound } from "lucide-react";
import { targets } from "@/lib/side-out";
import { makeBracket, maxTournamentPairs, readTournamentEntries, readTournamentOverview, readTournamentSetup, tournamentFormats,
  type Tournament, type TournamentClub, type TournamentEntrant, type TournamentEntryMode, type TournamentGroup, type TournamentOverview,
  type TournamentPlayer, type TournamentSetup, type TournamentTeam } from "@/lib/tournaments";
import { TournamentBoard, tournamentRequest } from "./tournaments";

const endpoint = "/api/admin/tournaments";
type GroupDraft = TournamentGroup & { pairs: TournamentTeam[] };
type Rosters = Record<TournamentEntryMode, GroupDraft[]>;
const blankPair = (id: number): TournamentTeam => ({ id, name: "", players: [{ name: "", club: "" }, { name: "", club: "" }] });
const blankGroup = (id: number): GroupDraft => ({ id, name: "", pairs: [blankPair(1)] });
const wizardSteps = ["Clubs or teams", "Players & pairs", "Bracket"];

function initialRosters(initial?: Tournament): Rosters {
  const rosters: Rosters = { clubs: [blankGroup(1), blankGroup(2)], teams: [blankGroup(1), blankGroup(2)] };
  if (initial?.entries) {
    rosters[initial.entries.mode] = initial.entries.groups.map((group) => ({
      ...group, pairs: initial.teams.filter((pair) => pair.entryId === group.id),
    }));
  } else if (initial) {
    rosters.teams = initial.teams.map((pair) => ({ id: pair.id, name: pair.name, pairs: [pair] }));
  }
  return rosters;
}

function PlayerField({ player, label, group, mode, change }: {
  player: TournamentPlayer; label: string; group: TournamentGroup; mode: TournamentEntryMode; change: (player: TournamentPlayer) => void;
}) {
  const listId = useId();
  const [searching, setSearching] = useState(false);
  const [browsing, setBrowsing] = useState(false);
  const [matches, setMatches] = useState<{ query: string; options: TournamentEntrant[] }>();
  const name = player.name.trim();
  const club = mode === "clubs" ? group.clubId : undefined;
  const query = browsing ? "" : name;
  const canSearch = browsing || (searching && query.length >= 2 && !query.includes("(@"));
  const options = matches?.query === query ? matches.options : [];
  const entrantName = ({ name, username }: TournamentEntrant) => `${name} (@${username})`;
  useEffect(() => {
    if (!canSearch) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ players: query });
    if (club) params.set("club", club);
    const timer = window.setTimeout(() => {
      void tournamentRequest<{ players: TournamentEntrant[] }>(`${endpoint}?${params}`, controller.signal)
        .then(({ players }) => { if (!controller.signal.aborted) setMatches({ query, options: players }); })
        .catch(() => { if (!controller.signal.aborted) setMatches({ query, options: [] }); });
    }, 180);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [canSearch, club, query]);

  function select(entrant: TournamentEntrant) {
    setSearching(false);
    setBrowsing(false);
    change({ name: entrantName(entrant), club: mode === "clubs" ? group.name : entrant.club });
  }

  return <div className="tournament-player-field">
    <div className={mode === "teams" ? "field-pair" : undefined}>
      <label>{label}<input required maxLength={70} placeholder={club ? "Search this club or enter a name" : "Search or enter a name"}
        value={player.name} list={listId} onChange={(event) => {
          const value = event.target.value;
          const option = options.find((entrant) => entrantName(entrant) === value);
          if (option) select(option);
          else { setSearching(true); setBrowsing(false); change({ ...player, name: value }); }
        }} /></label>
      {mode === "teams" && <label>Player club <small>Optional</small><input maxLength={70} value={player.club} onChange={(event) => change({ ...player, club: event.target.value })} /></label>}
    </div>
    <datalist id={listId}>{options.map((entrant) => <option key={entrant.username} value={entrantName(entrant)}>{entrant.club}</option>)}</datalist>
    {club && <button className="text-link" type="button" aria-expanded={browsing} onClick={() => setBrowsing(!browsing)}>{browsing ? "Hide club members" : `Pick a club member for ${label.toLowerCase()}`}</button>}
    {browsing && <label>Club members<select value="" onChange={(event) => {
      const entrant = options.find(({ username }) => username === event.target.value);
      if (entrant) select(entrant);
    }}>
      <option value="">{matches?.query !== "" ? "Loading members…" : options.length ? "Choose a member" : "Enter a name above"}</option>
      {options.map((entrant) => <option key={entrant.username} value={entrant.username}>{entrantName(entrant)}</option>)}
    </select><small>Type in the player field to search beyond this list.</small></label>}
  </div>;
}

export function TournamentSetupForm({ initial, pending, cancel, save }: {
  initial?: Tournament; pending: boolean; cancel: () => void; save: (setup: TournamentSetup) => void;
}) {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<TournamentEntryMode>(initial?.entries?.mode ?? (initial ? "teams" : "clubs"));
  const [overview, setOverview] = useState<TournamentOverview>(() => initial ?? { title: "", venue: "", format: "single-elimination", target: 11 });
  const [rosters, setRosters] = useState(() => initialRosters(initial));
  const [clubs, setClubs] = useState<TournamentClub[]>([]);
  const [clubError, setClubError] = useState(false);
  const [preview, setPreview] = useState<Tournament>();
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const groups = rosters[mode];
  const count = groups.reduce((total, { pairs }) => total + pairs.length, 0);
  const groupLabel = mode === "clubs" ? "Club" : "Team";
  const icons = [Shield, UsersRound, GitFork];
  const StepIcon = icons[step];

  useEffect(() => { heading.current?.focus(); }, [step]);
  useEffect(() => {
    const controller = new AbortController();
    void tournamentRequest<{ clubs: TournamentClub[] }>(`${endpoint}?clubs`, controller.signal)
      .then(({ clubs }) => { if (!controller.signal.aborted) setClubs(clubs); })
      .catch(() => { if (!controller.signal.aborted) setClubError(true); });
    return () => controller.abort();
  }, []);

  function changeGroups(next: GroupDraft[]) { setRosters((current) => ({ ...current, [mode]: next })); }
  function changeGroup(group: GroupDraft) { changeGroups(groups.map((row) => row.id === group.id ? group : row)); }
  function move(next: number) { setError(""); setStep(next); }
  function advance(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    try {
      const entries = readTournamentEntries({ mode, groups });
      if (step === 0) {
        setOverview(readTournamentOverview(overview));
        changeGroups(groups.map((group, index) => ({ ...group, ...entries.groups[index] })));
        move(1);
      } else if (step === 1) {
        const setup = readTournamentSetup({ ...overview, entries, teams: groups.flatMap((group) => group.pairs.map((pair) => ({ ...pair, entryId: group.id }))) });
        setPreview({ ...setup, id: initial?.id ?? "preview", version: initial?.version ?? 0, status: "draft", startedAt: null, endedAt: null,
          matches: makeBracket(setup.teams, setup.format) });
        move(2);
      } else if (preview) {
        const { title, venue, format, target, entries, teams } = preview;
        save({ title, venue, format, target, entries, teams });
      }
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Check the tournament setup."); }
  }

  return <form className="form-panel dialog-stack tournament-setup" onSubmit={advance} aria-busy={pending}>
    <h2>{initial ? "Edit tournament draft" : "Set up a tournament"}</h2>
    <ol className="tournament-steps" aria-label="Tournament setup">{wizardSteps.map((title, index) => <li key={title} aria-current={index === step ? "step" : undefined} className={index < step ? "tournament-step-done" : undefined}>{title}</li>)}</ol>
    <div className="onboarding-intro"><span className="onboarding-avatar"><StepIcon size={23} aria-hidden="true" /></span>
      <h3 ref={heading} tabIndex={-1}>{step === 0 ? "Choose who’s competing" : step === 1 ? "Build the doubles rosters" : "Review the bracket"}</h3></div>
    {step === 0 && <>
      <div className="field-pair"><label>Tournament name<input required maxLength={80} value={overview.title} onChange={(event) => setOverview({ ...overview, title: event.target.value })} /></label>
        <label>Venue<input required maxLength={120} value={overview.venue} onChange={(event) => setOverview({ ...overview, venue: event.target.value })} /></label></div>
      <div className="field-pair"><label>Format<select value={overview.format} onChange={(event) => setOverview({ ...overview, format: event.target.value as TournamentOverview["format"] })}>
        {Object.entries(tournamentFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Play to<select value={overview.target} onChange={(event) => setOverview({ ...overview, target: Number(event.target.value) as TournamentOverview["target"] })}>
          {targets.map((target) => <option key={target} value={target}>{target} points</option>)}</select></label></div>
      <fieldset className="tournament-mode-select"><legend>Enter by</legend><div>
        {(["clubs", "teams"] as const).map((option) => <label key={option} className={mode === option ? "tournament-mode-selected" : undefined}>
          <input type="radio" name="entry-mode" value={option} checked={mode === option} onChange={() => { setMode(option); setError(""); }} />
          <span><strong>{option === "clubs" ? "Clubs" : "Teams"}</strong><small>{option === "clubs" ? "Enter one or more doubles pairs per club." : "Enter named doubles teams."}</small></span></label>)}
      </div></fieldset>
      {mode === "clubs" && clubError && <p className="profile-empty">The club directory couldn’t be loaded. You can enter club names below.</p>}
      {groups.map((group, index) => <fieldset key={group.id} className="dialog-stack tournament-setup-pair">
        <legend>{groupLabel} {index + 1}</legend>
        {mode === "clubs" && <label>Registered club<select value={group.clubId ?? ""} onChange={(event) => {
          const club = clubs.find(({ id }) => id === event.target.value);
          changeGroup({ ...group, name: club?.name ?? group.name, clubId: club?.id });
        }}>
          <option value="">Enter a club name</option>
          {group.clubId && !clubs.some(({ id }) => id === group.clubId) && <option value={group.clubId}>{group.name}</option>}
          {clubs.map((club) => <option key={club.id} value={club.id} disabled={groups.some((row) => row.id !== group.id && row.clubId === club.id)}>{club.name} · {club.city}</option>)}
        </select></label>}
        <label>{groupLabel} name<input required maxLength={70} value={group.name} onChange={(event) => changeGroup({ ...group, name: event.target.value })} /></label>
        {groups.length > 2 && <button className="text-link" type="button" onClick={() => changeGroups(groups.filter(({ id }) => id !== group.id))}>Remove {groupLabel.toLowerCase()} {index + 1}</button>}
      </fieldset>)}
      <button type="button" className="button button-soft tournament-add" disabled={count >= maxTournamentPairs}
        onClick={() => changeGroups([...groups, blankGroup(Math.max(...groups.map(({ id }) => id)) + 1)])}><Plus size={16} /> Add {groupLabel.toLowerCase()}</button>
    </>}
    {step === 1 && <>
      <p className="profile-empty">{count} {count === 1 ? "pair" : "pairs"} entered. Each pair needs two players.</p>
      {groups.map((group) => <section key={group.id} className="tournament-roster-group" aria-label={group.name}>
        <h4>{group.name}</h4>
        {group.pairs.map((pair, index) => {
          function changePair(next: TournamentTeam) { changeGroup({ ...group, pairs: group.pairs.map((row) => row.id === pair.id ? next : row) }); }
          return <fieldset key={pair.id} className="dialog-stack tournament-setup-pair">
            {mode === "clubs" && <><legend>Pair {index + 1}</legend><label>Pair name <small>Optional</small><input value={pair.name} maxLength={70}
              placeholder={`${group.name} ${index + 1}`} onChange={(event) => changePair({ ...pair, name: event.target.value })} /></label></>}
            {pair.players.map((player, side) => <PlayerField key={`${group.clubId ?? "manual"}:${side}`} player={player} mode={mode} group={group} label={`Player ${side + 1}`} change={(next) => {
              const players: TournamentTeam["players"] = [...pair.players];
              players[side] = next;
              changePair({ ...pair, players });
            }} />)}
            {group.pairs.length > 1 && <button type="button" className="text-link" onClick={() => changeGroup({ ...group, pairs: group.pairs.filter(({ id }) => id !== pair.id) })}>Remove pair {index + 1}</button>}
          </fieldset>;
        })}
        {mode === "clubs" && <button type="button" className="button button-soft tournament-add" disabled={count >= maxTournamentPairs}
          onClick={() => changeGroup({ ...group, pairs: [...group.pairs, blankPair(Math.max(...group.pairs.map(({ id }) => id)) + 1)] })}><Plus size={16} /> Add pair to {group.name}</button>}
      </section>)}
    </>}
    {step === 2 && preview && <>
      <div className="tournament-review"><strong>{preview.title}</strong><span>{tournamentFormats[preview.format]} · {groups.length} {mode} · {preview.teams.length} pairs</span>
        <p>{preview.format === "round-robin" ? "Each pair plays every other pair once." : "The bracket uses the roster order for seeding and advances winners automatically."}</p></div>
      <TournamentBoard tournament={preview} preview />
    </>}
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="button-row tournament-setup-actions">
      {step > 0 && <button type="button" className="button button-secondary" disabled={pending} onClick={() => move(step - 1)}><ArrowLeft size={16} /> Back</button>}
      <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : step === 0 ? "Continue to players" : step === 1 ? "Preview bracket" : initial ? "Save changes" : "Save draft"}{step < 2 && <ArrowRight size={16} />}</button>
      <button type="button" className="button button-secondary" disabled={pending} onClick={cancel}>Cancel</button>
    </div>
  </form>;
}
