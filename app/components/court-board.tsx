"use client";

import { useRef } from "react";
import { matchStatus, type LiveMatch } from "@/lib/live-matches";
import { positions, type Team } from "@/lib/side-out";
import { Pickleball, PlayerPortrait } from "./player-art";
import { BattleRibbon } from "./points-battles";

const teams = [0, 1] as const;
const teamNames = ["Team A", "Team B"] as const;

export function CourtFace({ match, compact = false, rally }: {
  match: LiveMatch; compact?: boolean; rally?: (team: Team) => void;
}) {
  const lastTap = useRef<{ team: Team; time: number } | null>(null);
  const live = matchStatus(match) === "Live";
  const { setup, state } = match;
  const serve = positions(setup, state);

  function lineup(team: Team) {
    return <div className={`court-half court-half-${team}`} aria-label={teamNames[team]} role="group">
      {serve.lanes.filter((lane) => lane.team === team).map(({ player, side }) => {
        const serving = live && player === state.server;
        const receiving = live && player === serve.receiver;
        const name = setup.players[player];
        return <div key={side} className={`court-seat${serving ? " court-seat-serving" : ""}`}>
          <span className="court-seat-side">{side}</span>
          <div className="court-seat-avatar">
            <PlayerPortrait avatar={match.avatars?.[player]} photoUrl={match.photoUrls?.[player]} name={name} size={compact ? 32 : 54} />
            {serving && <span className="court-serve-ball" title="Serving"><Pickleball size={compact ? 16 : 22} /></span>}
          </div>
          <strong title={name}>{name}</strong>
          <span className={compact ? "sr-only" : "court-seat-role"}>{serving ? "Serving" : receiving ? "Receiving" : ""}</span>
        </div>;
      })}
    </div>;
  }

  const pointsBattle = match.battle && match.battle.status !== "cancelled";
  return <div className={`court-face${compact ? " court-face-compact" : ""}${pointsBattle ? " court-face-battle" : ""}`}>
    {pointsBattle && <BattleRibbon />}
    {lineup(0)}
    <div className="court-score-strip">
      {teams.map((team) => {
        const className = `court-score-tile${live && serve.serving === team ? " court-score-serving" : ""}`;
        const score = <><span>{teamNames[team]}</span><strong>{state.score[team]}</strong></>;
        return rally ? <button key={team} className={className} type="button"
          aria-label={`${teamNames[team]}, ${state.score[team]} points. Record rally for ${teamNames[team]}.`}
          onClick={(event) => {
            const now = performance.now();
            if (event.detail === 0 || (lastTap.current?.team === team && now - lastTap.current.time < 420)) {
              lastTap.current = null;
              rally(team);
            } else lastTap.current = { team, time: now };
          }}>{score}</button> : <div key={team} className={className}>{score}</div>;
      })}
    </div>
    {lineup(1)}
  </div>;
}

export function CourtBoard({ courts, canManage, canScore, ended = false, loading = false, open, setUp }: {
  courts: { name: string; match?: LiveMatch }[]; canManage: boolean; canScore: boolean; ended?: boolean; loading?: boolean;
  open: (index: number, match: LiveMatch) => void; setUp?: (index: number) => void;
}) {
  return <div className="court-board-grid">
    {courts.map(({ name, match }, index) => {
      const status = match ? matchStatus(match) : ended ? "Unused" : "Ready";
      const pointsBattle = match?.battle && match.battle.status !== "cancelled";
      const action = match ? (status === "Live" && canScore ? "Keep score" : status === "Final" && canScore && match.battle?.status === "live" ? "Confirm result" : "View score") : "Start match";
      return <article className={`court-board-card${pointsBattle ? " court-board-battle" : ""}`} key={index} aria-label={name}>
        <div className="court-board-card-heading"><h3>{name}</h3><span className={`court-status status-${status.toLowerCase()}`}>{status}</span></div>
        {match ? <>
          <CourtFace match={match} compact />
          {status === "Live" && <p className="court-board-call"><Pickleball size={14} /> {positions(match.setup, match.state).call}</p>}
        </> : <div className="court-board-empty"><Pickleball size={24} /><span>{loading ? "Checking for a match…" : ended ? "No match played" : "Court is free"}</span></div>}
        {(match || canManage) && <button className={`button ${canScore && status === "Live" ? "button-primary" : "button-soft"} wide`}
          type="button" disabled={!match && loading} onClick={() => match ? open(index, match) : setUp?.(index)}>
          {action}<span className="sr-only"> on {name}</span>
        </button>}
      </article>;
    })}
  </div>;
}
