"use client";

import { useEffect, useState } from "react";
import { Flame, Medal, Sparkles, Target, Trophy } from "lucide-react";
import type { PersonalProgressState } from "@/hooks/use-personal-progress";
import { weekCount } from "@/lib/challenges";
import { divisionFor, divisions, pointsPerGame, pointsPerOpenPlay, startingPoints, type Division, type LeaderboardPage } from "@/lib/leaderboard";
import { playerLevel, xpPerGame, xpPerLevel } from "@/lib/points-battles";
import { skillLevels, type Player } from "@/lib/players";
import { Pickleball, PlayerPortrait } from "./player-art";

async function rankings<T>(query: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(`/api/leaderboard?${query}`, { signal, cache: "no-store" });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "The leaderboard couldn’t be loaded.");
  return data;
}

function MatchRecord({ wins, losses }: { wins: number; losses: number }) {
  return <span className="rank-record"><span>{wins} {wins === 1 ? "win" : "wins"}</span><span>{losses} {losses === 1 ? "loss" : "losses"}</span></span>;
}

export function RankingCard({ player, open, challenges, create, progress }: {
  player: Player | null; open: () => void; challenges: () => void; create?: () => void; progress: PersonalProgressState;
}) {
  const { value, failed } = progress;
  const score = value?.me;

  return <section className="ranking-card" aria-labelledby="your-points-heading">
    <div className="ranking-card-art" aria-hidden="true">
      <Pickleball size={180} />
      <PlayerPortrait avatar={player?.avatar} photoUrl={player?.photoUrl} size={68} />
    </div>
    <div className="ranking-card-copy">
      <h2 id="your-points-heading">{player ? "Your progress" : "Start your climb"}</h2>
      {score ? <>
        <p className="ranking-score"><strong>{score.battlePoints.toLocaleString("en")}</strong> Battle Points</p>
        <div className="ranking-xp"><strong><Sparkles size={16} /> Level {playerLevel(score.xp)}</strong><span>{score.xp} XP</span>
          <progress aria-label="XP toward next level" value={score.xp % xpPerLevel} max={xpPerLevel} /></div>
        <MatchRecord wins={score.wins} losses={score.losses} />
        {value?.weekly && <p className="ranking-streak"><Flame size={15} /> {weekCount(value.weekly.streak)} in your play streak</p>}
      </> : player ? <p className="ranking-card-note" role="status">{failed ? "Your progress couldn’t be loaded." : score === null ? "Play a game to start earning XP." : "Loading your progress…"}</p>
        : <p className="ranking-score"><strong>{startingPoints}</strong> starting Battle Points</p>}
    </div>
    <div className="ranking-card-actions">
      {!player && create && <button className="button button-yellow" type="button" onClick={create}>Create profile</button>}
      <button className="ranking-link" type="button" onClick={open}><Trophy size={17} /> Leaderboard</button>
      <button className="ranking-link" type="button" onClick={challenges}><Target size={17} /> Challenges</button>
    </div>
  </section>;
}

const medals = ["🥇", "🥈", "🥉"];
const divisionOptions = Object.keys(divisions) as Division[];

export function Leaderboard({ player, scoreRevision }: { player: Player | null; scoreRevision: string }) {
  const [division, setDivision] = useState(() => player ? divisionFor(player.skill_level) : "beginner" as Division);
  const [page, setPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [board, setBoard] = useState<LeaderboardPage>();
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    void rankings<LeaderboardPage>(`division=${division}&page=${page}`, controller.signal)
      .then((next) => { if (!controller.signal.aborted) setBoard(next); })
      .catch((cause: unknown) => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : "The leaderboard couldn’t be loaded."); });
    return () => controller.abort();
  }, [division, page, attempt, scoreRevision]);

  function select(next: Division, nextPage = 1) {
    if (next === division && nextPage === page) return;
    setBoard(undefined);
    setError("");
    setDivision(next);
    setPage(nextPage);
  }

  const myDivision = board?.me && divisionFor(board.me.skill);
  return <section className="screen leaderboard-screen">
    <header className="leaderboard-hero">
      <div><h1>Leaderboard</h1><p>Every player starts at <strong>{startingPoints} rating</strong>.</p></div>
      <div className="leaderboard-trophy" aria-hidden="true"><Trophy size={40} strokeWidth={2.4} /></div>
      <div className="leaderboard-rules"><span>+{pointsPerGame} rating per win</span><span>−{pointsPerGame} rating per loss</span><span>+{xpPerGame} XP per game</span></div>
    </header>
    <div className="leaderboard-tabs" role="group" aria-label="Skill division">
      {divisionOptions.map((value) => <button key={value} type="button" className="tab" aria-pressed={division === value}
        onClick={() => select(value)}>{divisions[value].label}</button>)}
    </div>
    {board?.me && <aside className="leaderboard-personal">
      <PlayerPortrait avatar={board.me.avatar} photoUrl={board.me.photoUrl} size={44} />
      <div><strong>Your rating</strong><MatchRecord wins={board.me.wins} losses={board.me.losses} />
        <p className="rank-join-points"><Flame size={13} /> {board.me.battlePoints} Battle Points · {board.me.xp} XP</p></div>
      <strong className="leaderboard-personal-value">{board.me.points.toLocaleString("en")} <small>rating</small></strong>
      {myDivision && myDivision !== division && <button className="text-link" type="button" onClick={() => select(myDivision)}>My division</button>}
    </aside>}
    <section className="form-panel leaderboard-panel" aria-label={`${divisions[division].label} standings`}>
      {error ? <div className="load-error" role="alert"><span>{error}</span>
        <button className="text-link" type="button" onClick={() => { setError(""); setAttempt((value) => value + 1); }}>Try again</button></div>
        : !board ? <p className="profile-empty" role="status">Loading standings…</p>
          : board.players.length === 0 ? <div className="leaderboard-empty"><Medal size={27} /><p>{page > 1 ? "No more players on this page." : "No players in this division yet."}</p></div>
            : <ol className="leaderboard-list" aria-label="Ranked players">{board.players.map((entry) => {
              const isMe = board.me?.id === entry.id;
              const medal = entry.wins > 0 ? medals[entry.rank - 1] : undefined;
              const skill = skillLevels[entry.skill - 1];
              return <li className={`${medal && entry.rank === 1 ? "leaderboard-first" : ""} ${isMe ? "leaderboard-is-me" : ""}`} key={entry.id}>
                <span className="leaderboard-position" aria-label={`Rank ${entry.rank}`}>{medal ?? entry.rank}</span>
                <PlayerPortrait avatar={entry.avatar} photoUrl={entry.photoUrl} size={44} />
                <div className="leaderboard-player"><strong>{entry.name}{isMe && <small> You</small>}</strong><span>{skill.value}.0 {skill.name}</span></div>
                <div className="leaderboard-points"><strong>{entry.points.toLocaleString("en")} <small>rating</small></strong><MatchRecord wins={entry.wins} losses={entry.losses} /></div>
              </li>;
            })}</ol>}
      {board && (page > 1 || board.hasMore) && <div className="leaderboard-pagination">
        <button className="button button-secondary" type="button" disabled={page === 1} onClick={() => select(division, page - 1)}>Previous</button>
        <span>Page {page}</span>
        <button className="button button-secondary" type="button" disabled={!board.hasMore} onClick={() => select(division, page + 1)}>Next</button>
      </div>}
    </section>
    <details className="leaderboard-help">
      <summary>How rankings work</summary>
      <p>Registered guests earn {pointsPerOpenPlay} Battle Points after their first completed game at an Open Play. Hosted games give {xpPerGame} XP to each participant.</p>
      <p>Completed hosted matches with four checked-in profiles count when the host uses the roster to start the match. Practice and name-only games are casual.</p>
      <p>Novice players appear in Beginner, and Dink Wizards appear in Advanced. Your points follow you if you change levels.</p>
      <p>Portraits use <a href="https://www.dicebear.com/styles/adventurer/" target="_blank" rel="noreferrer">DiceBear Adventurer</a> by Lisa Wischofsky, licensed under <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>
    </details>
  </section>;
}
