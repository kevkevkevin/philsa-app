"use client";

import { useState, type FormEvent } from "react";
import { CalendarDays, Clock3, MapPin, Plus, UsersRound, Link2, Minus, Share2, LayoutGrid, Sparkles } from "lucide-react";
import {
  displayDate, jeddahDate, jeddahTime, levels, mapTarget, maxSessionCourts, sessionCourts,
  openPlayPrice, parsePriceHalalas, sessionDateParts, venueMapUrl, venueQuery, type Session, type SessionAction, type SessionInput, type Venue,
} from "@/lib/play";
import type { LiveMatch } from "@/lib/live-matches";
import { MapPreview } from "./ui";
import { PlayerPortrait } from "./player-art";
import { EndSessionButton } from "./end-session";
import { pointsPerOpenPlay } from "@/lib/leaderboard";
import type { Player } from "@/lib/players";
import { CourtBoard } from "./court-board";
import { SessionRecap } from "./open-play-recap";

export function OpenPlayEmpty() {
  return <div className="open-play-empty">
    <div className="pickle-mascot" aria-hidden="true">
      <span className="pickle-mascot-court" />
      <span className="pickle-mascot-sparkle">✦</span>
      <span className="pickle-mascot-sparkle">✧</span>
      <div className="pickle-mascot-player">
        <span className="pickle-mascot-arm" />
        <span className="pickle-mascot-wave" />
        <span className="pickle-mascot-leg" />
        <span className="pickle-mascot-leg" />
        <div className="pickle-mascot-ball"><span className="pickle-mascot-eyes" /><span className="pickle-mascot-smile" /></div>
      </div>
    </div>
    <div className="pickle-mascot-speech">
      <h3>No Open Play on the schedule yet!</h3>
      <p>Check back soon and grab a spot when the next session opens.</p>
    </div>
  </div>;
}

export function SessionCard({ session, open, index }: { session: Session; open: () => void; index: number }) {
  const parts = sessionDateParts(session.startsAt);
  const spots = session.capacity - session.players.length;
  const courtCount = sessionCourts(session).length;
  return (
    <article className="session-card">
      <div className="session-top">
        <div className={`date-tile date-${index % 2}`} aria-label={displayDate(session.startsAt)}>
          <span>{parts.month}</span><strong>{parts.day}</strong>
        </div>
        <div className="session-info">
          <div className="session-title"><h3>{session.title}</h3></div>
          <div className="session-meta"><MapPin size={15} /> {session.venue}{courtCount > 1 && ` · ${courtCount} courts`}</div>
          <div className="session-meta"><Clock3 size={15} /> {parts.weekday}, {jeddahTime(session.startsAt)}</div>
        </div>
        <span className={`level-pill level-${index % 2}`}>{session.level}</span>
      </div>
      <div className="session-bottom">
        <div className="availability">
          <div className="avatar-stack" aria-hidden="true">{session.players.slice(0, 3).map((player, i) =>
            <PlayerPortrait key={i} className="avatar" name={player} avatar={session.roster?.[i]?.avatar} photoUrl={session.roster?.[i]?.photoUrl} size={27} />)}</div>
          <span className={spots > 0 && !session.endedAt ? "spots-text" : ""}>{session.endedAt ? "Ended" : session.owned ? "Hosting" : session.joined ? "You’re in" : spots > 0 ? `${spots} spot${spots === 1 ? "" : "s"} left` : "Full"}</span>
        </div>
        <div className="session-card-actions">
          {session.priceHalalas != null && <span className="session-price">{openPlayPrice(session.priceHalalas)}</span>}
          <button type="button" className="button button-soft" onClick={open}>{session.hasRecap ? "View recap" : "View session"}<span className="sr-only">, {session.title}</span></button>
        </div>
      </div>
    </article>
  );
}

export function HostForm({ today, name, profileName, venue, venues, save }: {
  today: string; name: string; profileName?: string; venue?: Venue; venues: Venue[]; save: (input: SessionInput) => Promise<void>;
}) {
  const [selected, setSelected] = useState(venue?.id || "");
  const [capacity, setCapacity] = useState(8);
  const [courtCount, setCourtCount] = useState(1);
  const [mapUrl, setMapUrl] = useState(venue ? venueMapUrl(venue) : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const selectedVenue = venues.find((court) => court.id === selected);

  function chooseVenue(id: string) {
    setSelected(id);
    const next = venues.find((court) => court.id === id);
    setMapUrl(next ? venueMapUrl(next) : "");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const date = String(data.get("date"));
    const time = String(data.get("time"));
    const starts = new Date(`${date}T${time}:00+03:00`);
    if (!Number.isFinite(starts.getTime()) || starts.getTime() <= Date.now()) {
      setError("Choose a start date and time in the future, in Jeddah time.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await save({
        title: String(data.get("title")).trim(),
        host: profileName ?? String(data.get("host")).trim(),
        courts: Array.from({ length: courtCount }, (_, index) => String(data.get(`court-${index}`) || "").trim() || `Court ${index + 1}`),
        venue: selectedVenue?.name || String(data.get("venue")).trim(),
        mapUrl,
        startsAt: starts.toISOString(),
        duration: Number(data.get("duration")),
        level: String(data.get("level")) as SessionInput["level"],
        capacity: Number(data.get("capacity")),
        priceHalalas: parsePriceHalalas(String(data.get("price")).trim()),
        notes: String(data.get("notes")).trim(),
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not host the session.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="dialog-stack host-form" onSubmit={submit}>
      <label>Session name<input name="title" placeholder="e.g. Sunset doubles" maxLength={70} required /></label>
      <div className="field-pair">
        {profileName ? <p className="host-profile-name">Hosting as <strong>{profileName}</strong></p>
          : <label>Host name<input name="host" defaultValue={name} placeholder="Your name" maxLength={40} required /></label>}
        <label>Skill level<select name="level">{levels.map((level) => <option key={level}>{level}</option>)}</select></label>
      </div>
      <label>Venue<select value={selected} onChange={(event) => chooseVenue(event.target.value)}>
        <option value="">Custom location</option>
        {venues.map((court) => <option key={court.id} value={court.id}>{court.name}</option>)}
      </select></label>
      {!selectedVenue && <label>Location name or address<input name="venue" placeholder="e.g. Court name, Jeddah" maxLength={120} required /></label>}
      <div className="field-pair map-fields">
        <label><span className="field-label"><Link2 size={15} /> Map link <small>Optional</small></span>
          <input name="mapUrl" type="url" maxLength={1000} placeholder="https://maps.app.goo.gl/…" value={mapUrl} onChange={(event) => setMapUrl(event.target.value)} />
        </label>
        <label>Available courts<select value={courtCount} onChange={(event) => setCourtCount(Number(event.target.value))}>
          {Array.from({ length: maxSessionCourts }, (_, index) => index + 1).map((count) => <option key={count} value={count}>{count} {count === 1 ? "court" : "courts"}</option>)}
        </select></label>
      </div>
      <fieldset className="host-courts">
        <legend>Court names <small>Optional</small></legend>
        <div>{Array.from({ length: courtCount }, (_, index) => <label key={index}>
          <span className="sr-only">{`Court ${index + 1} number or name`}</span>
          <input name={`court-${index}`} placeholder={`Court ${index + 1}`} maxLength={40} />
        </label>)}</div>
      </fieldset>
      <div className="field-pair">
        <label>Date <small>Jeddah time</small><input name="date" type="date" min={jeddahDate()} defaultValue={today} required /></label>
        <label>Start time<input name="time" type="time" defaultValue="18:00" required /></label>
      </div>
      <div className="field-pair">
        <label>Max players <small>Includes the host</small>
          <span className="stepper"><button type="button" aria-label="Fewer players" disabled={capacity <= 4} onClick={() => setCapacity(Math.max(4, capacity - 1))}><Minus size={17} /></button>
            <input name="capacity" type="number" min={4} max={40} value={capacity || ""} onChange={(event) => setCapacity(Number(event.target.value))} required />
            <button type="button" aria-label="More players" disabled={capacity >= 40} onClick={() => setCapacity(Math.min(40, capacity + 1))}><Plus size={17} /></button></span>
        </label>
        <label>Duration<select name="duration" defaultValue="90">
          <option value="30">30 minutes</option><option value="60">1 hour</option><option value="90">1 hour 30 minutes</option><option value="120">2 hours</option><option value="180">3 hours</option><option value="240">4 hours</option><option value="360">6 hours</option>
        </select></label>
      </div>
      <label>Price per player (SAR) <small>Enter 0 for free play</small>
        <input name="price" type="number" inputMode="decimal" min={0} step="0.01" defaultValue="0" required />
      </label>
      <label>Notes <small>Optional</small><textarea name="notes" maxLength={500} rows={2} placeholder="What should players bring or know?" /></label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="button button-primary wide" disabled={saving}><Plus size={18} /> {saving ? "Posting…" : "Post open play"}</button>
    </form>
  );
}

export function SessionDetails({ session, player, profileLoading, needsAccount, restriction, venues, createProfile, matches, scoresLoading, canScore, update, openCourt, manage, manageBattles, openPlayer }: {
  session: Session; player: Player | null; profileLoading: boolean; needsAccount: boolean; createProfile: () => void;
  update: (action: SessionAction) => Promise<void>;
  openCourt: (courtIndex: number, match?: LiveMatch) => void; matches: LiveMatch[]; manage: () => void; manageBattles: () => void;
  scoresLoading: boolean; canScore: boolean;
  restriction: string; venues: Venue[];
  openPlayer: (id: string) => void;
}) {
  const [pending, setPending] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [error, setError] = useState("");
  const [shared, setShared] = useState(false);
  const venue = venues.find((court) => court.name === session.venue);
  const mapQuery = mapTarget(session.mapUrl, venue ? venueQuery(venue) : `${session.venue}, Jeddah`);
  const spots = session.capacity - session.players.length;
  const canJoin = spots > 0 && !session.endedAt && Date.parse(session.startsAt) > Date.now();
  const roster: NonNullable<Session["roster"]> = session.roster ?? session.players.map((name) => ({ name, host: name === session.host }));

  async function change(action: "join" | "leave" | "cancel") {
    setPending(true);
    setError("");
    try {
      await update(action);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Try again shortly.");
    } finally {
      setPending(false);
    }
  }

  async function share() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setError("");
      setShared(true);
    } catch {
      setError("Copy the session link from your browser address bar to share it.");
    }
  }

  return (
    <div className="dialog-stack">
      {session.endedAt && <p className="session-ended-note" role="status">Session ended {displayDate(session.endedAt)} at {jeddahTime(session.endedAt)}.</p>}
      {session.hasRecap && !restriction && <SessionRecap key={`${session.id}:${player?.id ?? "guest"}`} sessionId={session.id} />}
      <div className="location-line"><CalendarDays size={18} /><span>{displayDate(session.startsAt)} · {jeddahTime(session.startsAt)} · {session.duration} min</span></div>
      <div className="location-line"><MapPin size={18} /><span>{session.venue}</span></div>
      <div className="location-line"><UsersRound size={18} /><span>Hosted by {session.host} · {session.level}</span></div>
      {session.notes && <p>{session.notes}</p>}
      <div className="session-facts">
        <div><small>Price per player</small><strong>{session.priceHalalas == null ? "Price not listed" : openPlayPrice(session.priceHalalas)}</strong></div>
        {!!session.myJoinPoints || (!session.owned && (canJoin || (session.joined && !session.endedAt))) ?
          <div className="session-reward"><small>{session.myJoinPoints ? "Play reward earned" : "Finish a game to earn"}</small>
            <strong><Sparkles size={17} /> +{session.myJoinPoints || pointsPerOpenPlay} Battle Points</strong></div> : null}
      </div>
      {session.owned && !session.endedAt && <button className="button button-battle wide" type="button" onClick={manageBattles}>Manage Points Battles</button>}
      <section className="session-court-board" aria-labelledby="session-courts-heading">
        <h3 id="session-courts-heading"><LayoutGrid size={17} /> Court board</h3>
        <CourtBoard courts={sessionCourts(session).map((name, index) => ({ name, match: matches.find((item) => item.sessionId === session.id && item.courtIndex === index) }))}
          canManage={session.owned && !session.endedAt} canScore={canScore} ended={!!session.endedAt} loading={scoresLoading}
          open={openCourt} setUp={openCourt} />
      </section>
      <section className="form-panel session-roster" aria-labelledby="joined-players">
        <h3 id="joined-players"><UsersRound size={18} /> Joined players <small>{roster.length}/{session.capacity}</small></h3>
        {roster.length ? <ul>{roster.map((entry, index) => <li key={index}>
          {entry.profileId ? <button className="roster-profile-link" type="button" onClick={() => { if (entry.profileId) openPlayer(entry.profileId); }}>
            <PlayerPortrait avatar={entry.avatar} photoUrl={entry.photoUrl} name={entry.name} size={34} /><strong>{entry.name}</strong><span className="sr-only"> profile</span>
          </button> : <><PlayerPortrait avatar={entry.avatar} photoUrl={entry.photoUrl} name={entry.name} size={34} /><strong>{entry.name}</strong></>}
          {entry.host && <small>Host</small>}
        </li>)}</ul> : <p>No players have joined yet.</p>}
      </section>
      {error && <p className="form-error" role="alert">{error}</p>}
      {session.owned || session.joined || session.endedAt ? (
        <div className="dialog-stack">
          {session.owned && <button className="button button-primary wide" type="button" onClick={manage}><LayoutGrid size={17} /> {session.endedAt ? "View host dashboard" : "Manage open play"}</button>}
          {session.owned && !session.endedAt && <EndSessionButton end={() => update("end")} disabled={pending} />}
          <div className="button-row">
            <button className="button button-secondary" type="button" onClick={share}><Share2 size={17} /> {shared ? "Link copied" : "Share session"}</button>
            {!session.endedAt && (session.owned ? (
              <button className="button button-danger" type="button" disabled={pending} onClick={() => confirmCancel ? void change("cancel") : setConfirmCancel(true)}>
                {confirmCancel ? "Confirm cancellation" : "Cancel session"}
              </button>
            ) : <button className="button button-secondary" type="button" disabled={pending} onClick={() => void change("leave")}>Leave session</button>)}
          </div>
          {confirmCancel && !session.endedAt && <p className="form-error">Cancel this open play for all registered players?</p>}
        </div>
      ) : canJoin && restriction ? <p className="dialog-note">{restriction}</p> : canJoin ? (
        <div className="dialog-stack">
          {player && <p className="location-line">Joining as <strong>{player.display_name}</strong></p>}
          <button className="button button-primary wide" type="button" disabled={pending || profileLoading} onClick={player ? () => void change("join") : createProfile}>
            <UsersRound size={18} /> {pending ? "Joining…" : profileLoading ? "Loading your profile…" : player ? "Join open play" : needsAccount ? "Log in to join" : "Create a profile to join"}
          </button>
        </div>
      ) : <p className="dialog-note">{spots === 0 ? "All spots are filled." : "This session has already started."}</p>}
      <MapPreview query={mapQuery} link={session.mapUrl} name={session.venue} />
    </div>
  );
}
