"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type Ref } from "react";
import { CalendarDays, Check, Flame, ListChecks, MapPin, Play, Sparkles, UsersRound } from "lucide-react";
import { availablePlayers, suggestLineup, type HostedCourt, type HostedDashboard, type HostedPlay as PlaySummary, type RosterPlayer } from "@/lib/hosted-play";
import { displayDate, jeddahTime } from "@/lib/play";
import { matchCategory, matchCategoryLabels, skillLevels, type MatchCategory } from "@/lib/players";
import type { ReadyBattle } from "@/lib/points-battles";
import { playerTeam, targets, type DoublesSetup, type PlayerIndex } from "@/lib/side-out";
import { Pickleball, PlayerPortrait } from "./player-art";
import { EndSessionButton } from "./end-session";
import { CourtBoard } from "./court-board";
import { BattleRibbon } from "./points-battles";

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

function Roster({ roster, changing, checkIn, heading }: {
  roster: RosterPlayer[]; changing?: string; checkIn?: (player: RosterPlayer) => void; heading: Ref<HTMLHeadingElement>;
}) {
  return <section className="form-panel hosted-roster" aria-labelledby="host-roster">
    <h2 id="host-roster" ref={heading} tabIndex={-1}><ListChecks size={19} /> Player roster</h2>
    <ul className={checkIn ? undefined : "hosted-roster-closed"}>{roster.map((player) => {
      const level = skillLevels.find((option) => option.value === player.skill);
      return <li key={player.id}>
        <div className="host-player">
          <PlayerPortrait avatar={player.avatar} photoUrl={player.photoUrl} name={player.name} size={34} />
          <div><strong>{player.label}</strong>
            <small>{level ? `${level.value}.0 ${level.name}` : "Unrated"}{player.category ? ` · ${matchCategoryLabels[player.category]}` : ""}</small></div>
        </div>
        <div className="host-player-stats"><span className={player.playing || player.checkedIn ? "is-here" : ""}>
          {player.playing ? "On court" : player.eligible === false ? "Unavailable" : player.checkedIn ? "Arrived" : "Not arrived"}</span>
          <strong>{player.games} {player.games === 1 ? "game" : "games"}</strong>
        </div>
        {checkIn && <button type="button" className={`button ${player.checkedIn ? "button-secondary" : "button-soft"}`}
          aria-label={`${player.checkedIn ? "Undo check-in for" : "Check in"} ${player.label}`}
          onClick={() => checkIn(player)} disabled={player.playing || !!changing || (player.eligible === false && !player.checkedIn)}>
          {changing === player.id ? "Saving…" : player.checkedIn ? <><Check size={15} /> Undo check-in</> : "Check in"}
        </button>}
      </li>;
    })}</ul>
    {!roster.length && <p className="profile-empty">Players who join this open play will appear here.</p>}
  </section>;
}

function isFree(court: HostedCourt) {
  return court.status !== "Live" && court.match?.battle?.status !== "live";
}

function ReadyBattleCard({ battle, players, courts, starting, start, showRoster }: {
  battle: ReadyBattle; players: RosterPlayer[]; courts: HostedCourt[]; starting: boolean;
  start: (court: HostedCourt, lineup: RosterPlayer[], setup: Omit<DoublesSetup, "players">, battleId: string) => void;
  showRoster: () => void;
}) {
  const [selectedCourt, setSelectedCourt] = useState<number>();
  const court = courts.find(({ index }) => index === selectedCourt) ?? courts[0];
  const missing = players.filter((player) => !player.checkedIn);
  const playing = players.filter((player) => player.playing);
  const ready = players.length === 4 && !missing.length && !playing.length;
  const pot = battle.stake * 4;

  return <li className="host-battle dialog-stack">
    <div className="battle-invite-heading"><strong>{pot} points in the pot · Play to 11</strong><span>All four accepted</span></div>
    <div className="battle-teams">{[0, 1].map((team) => <div key={team}>
      <strong>Team {team === 0 ? "A" : "B"}</strong>
      {players.slice(team * 2, team * 2 + 2).map((player) => <span key={player.id}>
        <PlayerPortrait avatar={player.avatar} photoUrl={player.photoUrl} name={player.name} size={24} />{player.label}</span>)}
    </div>)}</div>
    {missing.length > 0 && <p className="profile-empty">Check in {missing.map((player) => player.label).join(", ")} before starting. <button className="text-link" type="button" onClick={showRoster}>Go to check-in</button></p>}
    {playing.length > 0 && <p className="profile-empty">Still on court · {playing.map((player) => player.label).join(", ")}</p>}
    <div className="host-battle-actions">
      {court ? <label>Court<select value={court.index} disabled={starting} onChange={(event) => setSelectedCourt(Number(event.target.value))}>
        {courts.map((row) => <option key={row.index} value={row.index}>{row.name}</option>)}
      </select></label> : <p className="profile-empty">Waiting for a court to open.</p>}
      <button className="button button-battle" type="button" disabled={!ready || !court || starting} onClick={() => {
        if (ready && court) start(court, players, { target: 11, start: { server: 0, receiver: 2, side: "right", turn: 2, score: [0, 0] } }, battle.id);
      }}><Flame size={17} /> {starting ? "Starting…" : "Start Points Battle"}</button>
    </div>
  </li>;
}

function MatchBuilder({ data, selectedCourt, selectCourt, heading, pending, start, score, showRoster }: {
  data: HostedDashboard; selectedCourt?: number; selectCourt: (index: number) => void; heading: Ref<HTMLHeadingElement>; pending: boolean;
  start: (court: HostedCourt, roster: RosterPlayer[], setup: Omit<DoublesSetup, "players">, battleId?: string) => void;
  score: (court: HostedCourt) => void;
  showRoster: () => void;
}) {
  const [category, setCategory] = useState<MatchCategory | "">("");
  const [manual, setManual] = useState(false);
  const [chosen, setChosen] = useState<string[]>(["", "", "", ""]);
  const [target, setTarget] = useState<DoublesSetup["target"]>(11);
  const [server, setServer] = useState<PlayerIndex>(0);
  const [receiver, setReceiver] = useState<PlayerIndex>(2);
  const [battleId, setBattleId] = useState("");
  const battles = data.battles ?? [];
  const battle = battles.find((row) => row.id === battleId);
  const court = data.courts.find((row) => row.index === selectedCourt) ?? data.courts.find(isFree) ?? data.courts[0];
  const players = availablePlayers(data.roster, battleId ? "" : category);
  const selectedPlayers = battleId ? battle?.rosterIds ?? [] : chosen;
  const lineup = battleId || manual ? selectedPlayers.map((id) => players.find((player) => player.id === id)).filter((player) => player !== undefined) : suggestLineup(players);
  const ready = lineup.length === 4;
  const free = isFree(court);
  const receiverChoices: PlayerIndex[] = playerTeam(server) === 0 ? [2, 3] : [0, 1];
  const teams = ["Team A player 1", "Team A player 2", "Team B player 1", "Team B player 2"];
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (ready && free && !pending) start(court, lineup, { target, start: { server, receiver, side: "right", turn: 2, score: [0, 0] } }, battle?.id);
  }

  return <form className="form-panel hosted-builder dialog-stack" onSubmit={submit}>
    <h2 ref={heading} tabIndex={-1}><Pickleball size={22} /> Start a match</h2>
    <label>Court<select value={court.index} onChange={(event) => selectCourt(Number(event.target.value))}>
      {data.courts.map((row) => <option key={row.index} value={row.index}>{row.name} · {row.status}</option>)}
    </select></label>
    {free ? <>
      {(battles.length > 0 || battleId) && <label>Match type<select value={battleId} onChange={(event) => setBattleId(event.target.value)}>
        <option value="">Regular match</option>
        {battleId && !battle && <option value={battleId}>Battle unavailable</option>}
        {battles.map((row) => <option value={row.id} key={row.id}>
          Points Battle · {row.stake} each · {row.rosterIds.map((id) => data.roster.find((player) => player.id === id)?.label).join(" / ")}
        </option>)}
      </select></label>}
      {battle && <div className="battle-pot"><BattleRibbon /> {battle.stake * 4} points in the pot</div>}
      {!battleId && <div className="tabs" role="group" aria-label="Pairing method">
        <button className="tab" type="button" aria-pressed={!manual} onClick={() => setManual(false)}>Smart matchmaking</button>
        <button className="tab" type="button" aria-pressed={manual} onClick={() => setManual(true)}>Pick players</button>
      </div>}
      <div className="field-pair">
        {!battleId && <label>Match group<select value={category} onChange={(event) => { setCategory(matchCategory(event.target.value) ?? ""); setChosen(["", "", "", ""]); }}>
          <option value="">All players</option><option value="women">Women only</option><option value="men">Men only</option>
        </select></label>}
        <label>Play to<select value={target} onChange={(event) => setTarget(Number(event.target.value) as DoublesSetup["target"])}>
          {targets.map((value) => <option key={value} value={value}>{value} points</option>)}
        </select></label>
      </div>
      {(battleId ? !ready : players.length < 4) && <div className="host-lineup-note">
        <p className="profile-empty">{battleId && !battle ? "This battle is no longer ready." :
          `${battleId ? lineup.length : players.length} of 4 players ready${!battleId && category ? " in this group" : ""}. Players must be checked in and off court.`}</p>
        <button className="text-link" type="button" onClick={showRoster}>Go to player check-in</button>
      </div>}
      {manual && !battleId ? <div className="field-pair">
          {teams.map((label, index) => {
            const selected = players.some((player) => player.id === chosen[index]) ? chosen[index] : "";
            return <label key={label}>{label}<select value={selected} required onChange={(event) =>
              setChosen((current) => current.map((value, i) => i === index ? event.target.value : value))}>
              <option value="">Choose player</option>
              {data.roster.filter((player) => (!category || player.category === category) && (player.id === chosen[index] || !chosen.includes(player.id)))
                .map((player) => <option value={player.id} key={player.id} disabled={player.eligible === false || !player.checkedIn || player.playing}>
                  {player.label} · {player.games} {player.games === 1 ? "game" : "games"}{player.eligible === false ? " · Unavailable" : player.playing ? " · On court" : !player.checkedIn ? " · Check in first" : ""}
                </option>)}
            </select></label>;
          })}
        </div> : ready && <>
          <div className="field-pair host-lineup-preview">
            {[0, 1].map((team) => <div key={team}><strong>Team {team === 0 ? "A" : "B"}</strong>
              {lineup.slice(team * 2, team * 2 + 2).map((player) => <span key={player.id}><PlayerPortrait avatar={player.avatar} photoUrl={player.photoUrl} name={player.name} size={24} />{player.label}
                <small>{player.skill ? `${player.skill}.0` : "Unrated"} · {player.games} {player.games === 1 ? "game" : "games"}</small></span>)}</div>)}
          </div>
          <p className="profile-empty">{battleId ? "All four players accepted this lineup and stake." : "Players with fewer games go first. Ratings help balance the teams."}</p>
        </>}
      {ready && <div className="field-pair">
        <label>First server<select value={server} onChange={(event) => {
          const next = Number(event.target.value) as PlayerIndex;
          setServer(next);
          if (playerTeam(next) === playerTeam(receiver)) setReceiver(playerTeam(next) === 0 ? 2 : 0);
        }}>{lineup.map((player, index) => <option value={index} key={player.id}>{player.label}</option>)}</select></label>
        <label>First receiver<select value={receiver} onChange={(event) => setReceiver(Number(event.target.value) as PlayerIndex)}>
          {receiverChoices.map((index) => <option value={index} key={lineup[index].id}>{lineup[index].label}</option>)}
        </select></label>
      </div>}
      {ready && <p className="profile-empty">
        {lineup.every((player) => player.canRank) ? "Ranked match · leaderboard rating updates when the game finishes." : "Casual match · PHILSA profiles can earn match XP."}
      </p>}
      <button className="button button-primary wide" disabled={!ready || pending}><Play size={17} /> {pending ? "Starting…" : battleId ? "Start Points Battle" : manual ? "Start match" : "Start suggested match"}</button>
    </> : <button type="button" className="button button-primary wide" onClick={() => score(court)}><Play size={17} /> Open scorekeeper</button>}
  </form>;
}

export function HostedPlayDashboard({ id, initialCourt, focusBattles, back, start, score, end, recap }: {
  id: string; initialCourt?: number; focusBattles?: boolean; back: () => void;
  start: (play: PlaySummary, court: HostedCourt, lineup: RosterPlayer[], setup: Omit<DoublesSetup, "players">, battleId?: string) => Promise<void>;
  score: (play: PlaySummary, court: HostedCourt) => void;
  end: (id: string) => Promise<string>;
  recap: () => void;
}) {
  const [data, setData] = useState<HostedDashboard>();
  const [error, setError] = useState("");
  const [actionError, setActionError] = useState("");
  const [changing, setChanging] = useState<string>();
  const [starting, setStarting] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [selectedCourt, setSelectedCourt] = useState(initialCourt);
  const sequence = useRef(0);
  const rosterHeading = useRef<HTMLHeadingElement>(null);
  const setupHeading = useRef<HTMLHeadingElement>(null);
  const battleHeading = useRef<HTMLHeadingElement>(null);
  const ready = !!data && !data.session.endedAt;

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
  useEffect(() => {
    if (!ready) return;
    if (focusBattles) battleHeading.current?.focus();
    else if (initialCourt !== undefined) setupHeading.current?.focus();
  }, [ready, initialCourt, focusBattles]);

  async function checkIn(player: RosterPlayer) {
    setChanging(player.id);
    setActionError("");
    try { await hostedRequest("", { sessionId: id, playerId: player.id, checkedIn: !player.checkedIn }); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "Check-in couldn’t be updated."); }
    finally { await load(); setChanging(undefined); }
  }

  async function assignScorer(playerId: string) {
    setAssigning(true);
    setActionError("");
    try { await hostedRequest("", { action: "assign-scorer", sessionId: id, playerId: playerId || null }); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "Scoring access couldn’t be updated."); }
    finally { await load(); setAssigning(false); }
  }

  async function startMatch(court: HostedCourt, lineup: RosterPlayer[], setup: Omit<DoublesSetup, "players">, battleId?: string) {
    if (!data || starting) return;
    setStarting(true);
    setActionError("");
    try { await start(data.session, court, lineup, setup, battleId); }
    catch (cause) { setActionError(cause instanceof Error ? cause.message : "The match couldn’t start."); await load(); }
    finally { setStarting(false); }
  }

  async function finish() {
    const endedAt = await end(id);
    sequence.current++;
    setData((current) => current && ({
      ...current, session: { ...current.session, endedAt },
      roster: current.roster.map((player) => ({ ...player, playing: false })),
      courts: current.courts.map((court) => court.status === "Live" && court.match
        ? { ...court, status: "Ended", match: { ...court.match, ended: true } } : court),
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
      {data.session.endedAt ? <div className="button-row"><p className="session-ended-note" role="status">Session ended {displayDate(data.session.endedAt)} at {jeddahTime(data.session.endedAt)}.</p>
        <button className="button button-soft" type="button" onClick={recap}><Sparkles size={17} /> My recap</button></div>
        : <EndSessionButton end={finish} disabled={starting || assigning || Boolean(changing)} />}
      <div className="hosted-summary">
        <div><strong>{data.roster.length}/{data.session.capacity}</strong><span>Registered</span></div>
        <div><strong>{data.roster.filter((player) => player.checkedIn).length}</strong><span>Checked in</span></div>
        <div><strong>{data.games}</strong><span>Completed games</span></div>
      </div>
      {ready && <section className="form-panel host-battles" aria-labelledby="host-battle-heading">
        <h2 ref={battleHeading} id="host-battle-heading" tabIndex={-1}><Flame size={21} /> Points Battles</h2>
        {data.battles.length ? <ul className="battle-inbox">
          {data.battles.map((battle) => <ReadyBattleCard key={battle.id} battle={battle}
            players={battle.rosterIds.flatMap((id) => data.roster.filter((player) => player.id === id))}
            courts={data.courts.filter(isFree)} starting={starting} showRoster={() => rosterHeading.current?.focus()}
            start={(court, lineup, setup, battleId) => void startMatch(court, lineup, setup, battleId)} />)}
        </ul> : <p className="profile-empty">A battle appears here once all four players accept.</p>}
      </section>}
      <section className="hosted-court-board" aria-labelledby="hosted-courts-heading">
        <h2 id="hosted-courts-heading"><Pickleball size={24} /> Court board</h2>
        <CourtBoard courts={data.courts} canManage={ready} canScore={ready} ended={!!data.session.endedAt}
          open={(index) => score(data.session, data.courts[index])}
          setUp={(index) => { setSelectedCourt(index); setupHeading.current?.focus(); }} />
      </section>
      {ready && <section className="form-panel scorer-assignment">
        <label>Session scorer<select value={data.scorerId ?? ""} onChange={(event) => void assignScorer(event.target.value)}
          disabled={assigning} aria-describedby="scorer-help">
          <option value="">Host only</option>
          {data.roster.filter((player) => !player.host && (player.eligible !== false || player.id === data.scorerId))
            .map((player) => <option key={player.id} value={player.id} disabled={player.eligible === false}>{player.label}{player.eligible === false ? " · Unavailable" : ""}</option>)}
        </select></label>
        <p id="scorer-help" role={assigning ? "status" : undefined}>{assigning ? "Updating scoring access…" : "Choose a registered player to help keep score on any court."}</p>
      </section>}
      <div className="hosted-grid">
        {ready && <MatchBuilder data={data} selectedCourt={selectedCourt} selectCourt={setSelectedCourt} heading={setupHeading} pending={starting}
            start={(court, lineup, setup, battleId) => void startMatch(court, lineup, setup, battleId)} score={(court) => score(data.session, court)}
            showRoster={() => rosterHeading.current?.focus()} />}
        <Roster roster={data.roster} heading={rosterHeading} changing={changing} checkIn={data.session.endedAt ? undefined : (player) => void checkIn(player)} />
      </div>
    </>}
  </section>;
}
