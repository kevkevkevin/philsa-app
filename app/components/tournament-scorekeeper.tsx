"use client";

import { useState } from "react";
import { PencilLine, RotateCcw, Trophy } from "lucide-react";
import { gameWinner, positions, type Team } from "@/lib/side-out";
import { tournamentCourtMatch, tournamentCourtScorer, type Tournament, type TournamentMatch, type TournamentScoreAction } from "@/lib/tournaments";
import { CourtFace } from "./court-board";
import { ManualScoreForm } from "./match";

export function TournamentScorekeeper({ tournament, match, canScore, pending, submit }: {
  tournament: Tournament; match: TournamentMatch; canScore: boolean; pending: boolean; submit: (action: TournamentScoreAction) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState<number>();
  const court = tournamentCourtMatch(tournament, match);
  if (!court) return null;
  const editable = canScore && tournament.status === "live" && match.status === "live";
  const { setup, state, version } = court;
  const serving = positions(setup, state);
  const winner = gameWinner(state.score, setup.target);
  const official = tournamentCourtScorer(tournament, match.court);
  const winningPair = winner === null ? undefined : tournament.teams.find(({ id }) => id === match.teams[winner]);
  const rally = (team: Team) => void submit({ action: "rally", matchId: match.id, matchVersion: version, winner: team });

  if (editing && editable) return <ManualScoreForm match={court} pending={pending} close={() => setEditing(false)}
    note={`Play to ${setup.target}, win by two. Confirm a winning score after saving it.`} save={(entry, revision) => {
      void submit({ action: "set-score", matchId: match.id, matchVersion: revision, entry }).then((saved) => { if (saved) setEditing(false); });
    }} />;

  return <div className="live-score-panel">
    <CourtFace match={court} rally={editable && winner === null && !pending ? rally : undefined} />
    <div className="form-panel score-panel">
      <div className="live-score-call" aria-live="polite">
        {winner === null ? <><strong aria-label={`Score call ${serving.call}`}>{serving.call}</strong>
          <span>{setup.players[state.server]} serves from the {serving.side} to {setup.players[serving.receiver]} · Server {state.turn}</span>
          {state.event === "side-out" && <p className="serve-event">Side-out · Team {serving.serving === 0 ? "A" : "B"} to serve</p>}
          {state.event === "second-server" && <p className="serve-event">Second server</p>}</>
          : <div className="winner"><Trophy size={21} /><strong>{match.status === "final" ? `${winningPair?.name ?? "Winning pair"} wins` : "Awaiting final score confirmation"}</strong></div>}
      </div>
      {official && <p className="profile-empty">Scorer · {official.name}</p>}
      {editable && <div className="dialog-stack">
        {winner === null ? <><p className="scorekeeper-tip">Double-tap a team’s score or use a rally button.</p>
          <div className="field-pair rally-actions">{([0, 1] as const).map((team) => <button key={team} type="button" disabled={pending}
            className={`button ${team === serving.serving ? "button-primary" : "button-secondary"}`}
            onClick={() => rally(team)}>Team {team === 0 ? "A" : "B"} won rally</button>)}</div></> : <div className="dialog-stack">
          {confirming === version && <p>Confirm {state.score.join("–")} and save the result for {winningPair?.name ?? "the winning pair"}.</p>}
          <button type="button" className="button button-primary" disabled={pending} onClick={() => {
            if (confirming === version) void submit({ action: "finish-match", matchId: match.id, matchVersion: version });
            else setConfirming(version);
          }}>{confirming === version ? "Confirm final score" : "Finish match"}</button>
        </div>}
        <div className="button-row">
          <button type="button" className="button button-soft" disabled={pending} onClick={() => { setConfirming(undefined); setEditing(true); }}><PencilLine size={16} /> Enter score</button>
          <button type="button" className="button button-secondary" disabled={pending || !court.lastChange}
            onClick={() => { setConfirming(undefined); void submit({ action: "undo", matchId: match.id, matchVersion: version }); }}><RotateCcw size={16} /> {court.lastChange === "manual-score" ? "Undo score edit" : "Undo rally"}</button>
        </div>
      </div>}
    </div>
  </div>;
}
