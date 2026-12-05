"use client";

import { Activity, MapPin, Play } from "lucide-react";
import type { LiveMatch } from "@/lib/live-matches";
import { displayDate, jeddahTime, sessionCourts, type Session } from "@/lib/play";
import { CourtBoard } from "./court-board";

export function LiveMatchBoard({ sessions, matches, scoringSessions, location, selectLocation, loading, error, refresh, open, practice }: {
  sessions: Session[]; matches: LiveMatch[]; location: string; selectLocation: (name: string) => void;
  scoringSessions: string[];
  loading: boolean; error: string; refresh: () => void; open: (session: Session, index: number, match?: LiveMatch) => void; practice: () => void;
}) {
  const locations = [...new Set(sessions.map((session) => session.venue))].sort((a, b) => a.localeCompare(b));
  const activeLocation = locations.includes(location) ? location : "";
  const listed = sessions.filter((session) => !activeLocation || session.venue === activeLocation);
  const matchByCourt = new Map(matches.map((match) => [`${match.sessionId}:${match.courtIndex}`, match]));

  return <section className="screen live-board">
    <header className="screen-heading live-heading">
      <div><p className="section-kicker"><Activity size={17} /> SIDE-OUT DOUBLES</p><h1>Live scores</h1><p>Follow every court at a location.</p></div>
      <button type="button" className="button button-secondary" onClick={practice}><Play size={17} /> Practice scorekeeper</button>
    </header>
    {locations.length > 0 && <label className="location-filter"><span><MapPin size={17} /> Location</span>
      <select value={activeLocation} onChange={(event) => selectLocation(event.target.value)}>
        <option value="">All locations</option>
        {locations.map((name) => <option key={name}>{name}</option>)}
      </select>
    </label>}
    {error && <div className="load-error" role="alert"><span>{error}</span><button className="text-link" type="button" onClick={refresh}>Try again</button></div>}
    {!listed.length && <div className="empty"><Activity size={25} /><h3>{loading ? "Loading open play…" : "No open play to follow yet"}</h3></div>}
    {listed.map((session) => (
      <section className="live-session" key={session.id} aria-labelledby={`live-${session.id}`}>
        <div className="live-session-heading"><div>
          <h2 id={`live-${session.id}`}>{session.venue}</h2>
          <p>{session.title} · {displayDate(session.startsAt)} · {jeddahTime(session.startsAt)}</p>
        </div>{(session.owned || scoringSessions.includes(session.id)) && <span className="level-pill level-0">{session.owned ? "You’re hosting" : "You’re scoring"}</span>}</div>
        <CourtBoard courts={sessionCourts(session).map((name, index) => ({ name, match: matchByCourt.get(`${session.id}:${index}`) }))}
          canManage={session.owned} canScore={session.owned || scoringSessions.includes(session.id)} loading={loading}
          open={(index, match) => open(session, index, match)} setUp={(index) => open(session, index)} />
      </section>
    ))}
  </section>;
}
