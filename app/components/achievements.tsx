"use client";

import { Award, Check, ChevronRight, Flag, Flame, LockKeyhole, Medal, Sparkles, Target, Trophy } from "lucide-react";
import { achievementCollection, type AchievementProgress } from "@/lib/achievements";
import type { PersonalProgressState } from "@/hooks/use-personal-progress";

const badgeIcons = { "first-serve": Flag, "first-victory": Medal, "rally-regular": Target, "on-fire": Flame, "clean-sweep": Sparkles, "battle-champ": Trophy };
type Badge = ReturnType<typeof achievementCollection>[number];

function BadgeMedallion({ badge }: { badge: Badge }) {
  const Icon = badgeIcons[badge.id];
  return <span className={`badge-medallion badge-${badge.id}${badge.earned ? "" : " badge-locked"}`} aria-hidden="true"><Icon size={26} /></span>;
}

export function AchievementShelf({ progress, open }: { progress?: AchievementProgress | null; open: () => void }) {
  const badges = achievementCollection(progress);
  const earned = badges.filter((badge) => badge.earned);
  return <section className="form-panel achievement-shelf" aria-labelledby="profile-achievements">
    <div className="section-heading"><div><h2 id="profile-achievements"><Award size={20} /> Achievements</h2>
      {progress && <p>{earned.length} of {badges.length} unlocked</p>}</div>
      <button className="text-link" type="button" onClick={open}>View all badges <ChevronRight size={15} /></button></div>
    {earned.length > 0 ? <ul className="achievement-shelf-list">{earned.map((badge) => <li key={badge.id}>
      <BadgeMedallion badge={badge} /><strong>{badge.title}</strong></li>)}</ul> : progress && <p className="profile-empty">Finish your first hosted game to earn First Serve.</p>}
  </section>;
}

export function AchievementsScreen({ playerId, loading, restriction, progress, create }: {
  playerId?: string; loading: boolean; restriction: string; progress: PersonalProgressState; create: () => void;
}) {
  const stats = progress.value?.achievements;
  const badges = achievementCollection(stats);
  const earned = badges.filter((badge) => badge.earned).length;

  return <section className="screen achievements-screen">
    <header className="achievements-hero">
      <div><h1>Achievements</h1><p>{stats ? `${earned} of ${badges.length} badges unlocked` : "Badges for milestones on court."}</p></div>
      <span className="achievements-hero-icon" aria-hidden="true"><Award size={38} /></span>
    </header>
    {restriction ? <p className="load-error" role="status">{restriction}</p> : loading || (playerId && !progress.value && !progress.failed)
      ? <p className="profile-empty" role="status">Loading your badges…</p>
      : !playerId && <div className="form-panel challenge-join"><p>Create a player profile to start collecting badges.</p>
        <button className="button button-primary" type="button" onClick={create}>Get started</button></div>}
    {playerId && (progress.failed || (progress.value && !stats)) && <div className="load-error" role="alert"><span>Your badges couldn’t refresh.</span>
      <button className="text-link" type="button" onClick={progress.retry}>Try again</button></div>}

    <ul className="achievements-list" aria-label="Achievement badges">{badges.map((badge) => <li className="achievement-card" key={badge.id}>
      <div className="achievement-card-top"><BadgeMedallion badge={badge} />
        <span className={badge.earned ? "badge-status badge-unlocked" : "badge-status"}>
          {badge.earned ? <Check size={14} aria-hidden="true" /> : <LockKeyhole size={14} aria-hidden="true" />}
          {badge.earned ? "Unlocked" : "Locked"}</span></div>
      <div><h2>{badge.title}</h2><p>{badge.description}</p></div>
      {stats && !badge.earned && <div className="achievement-progress">
        <progress aria-label={`${badge.title} progress`} value={badge.current} max={badge.target} />
        <span>{badge.current}/{badge.target}</span>
      </div>}
    </li>)}</ul>
  </section>;
}
