"use client";

import { Activity, MapPin, Play } from "lucide-react";
import { matchStatus, type LiveMatch } from "@/lib/live-matches";
import { displayDate, jeddahTime, sessionCourts, type Session } from "@/lib/play";
import { positions } from "@/lib/side-out";

export function LiveMatchBoard({ sessions, matches, location, selectLocation, loading, error, refresh, open, practice }: {
  sessions: Session[]; matches: LiveMatch[]; location: string; selectLocation: (name: string) => void;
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
        </div>{session.owned && <span className="level-pill level-0">You’re hosting</span>}</div>
        <div className="live-court-grid">
          {sessionCourts(session).map((court, index) => {
            const match = matchByCourt.get(`${session.id}:${index}`);
            const stage = match ? matchStatus(match) : "Ready";
            const call = match && stage === "Live" ? positions(match.setup, match.state) : null;
            return <article className="live-court" key={index} aria-label={court}>
              <div className="live-court-heading"><h3>{court}</h3><span className={`court-status status-${stage.toLowerCase()}`}>{stage}</span></div>
              {match ? <>
                <div className="court-card-teams">
                  <div><strong>Team A</strong><span>{match.setup.players.slice(0, 2).join(" & ")}</span></div>
                  <strong className="court-card-point" aria-label={`Team A score ${match.state.score[0]}`}>{match.state.score[0]}</strong>
                  <div><strong>Team B</strong><span>{match.setup.players.slice(2).join(" & ")}</span></div>
                  <strong className="court-card-point" aria-label={`Team B score ${match.state.score[1]}`}>{match.state.score[1]}</strong>
                </div>
                {call && <p className="court-card-serve">{call.call} · {match.setup.players[match.state.server]} serving</p>}
              </> : <p className="court-card-serve">{loading ? "Checking for a score…" : "Waiting for the host to start"}</p>}
              {(match || session.owned) && <button className={`button ${session.owned ? "button-soft" : "button-secondary"} wide`} type="button"
                disabled={!match && loading} onClick={() => open(session, index, match)}>
                {session.owned && !match ? "Start match" : session.owned && stage === "Live" ? "Manage match" : "View score"}<span className="sr-only"> on {court}</span>
              </button>}
            </article>;
          })}
        </div>
      </section>
    ))}
  </section>;
}
