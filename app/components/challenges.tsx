"use client";

import { Award, CalendarDays, Check, Flame, MapPin, Sparkles, Target, Zap } from "lucide-react";
import type { PersonalProgressState } from "@/hooks/use-personal-progress";
import { weekCount, weeklyChallenges } from "@/lib/challenges";

const challengeIcons = { "first-dink": Sparkles, "triple-rally": Zap, "court-hopper": MapPin };
const weekDates = new Intl.DateTimeFormat("en", { timeZone: "Asia/Riyadh", month: "short", day: "numeric" });

export function ChallengesScreen({ playerId, loading, restriction, progress, browse, create, openAchievements }: {
  playerId?: string; loading: boolean; restriction: string; progress: PersonalProgressState;
  browse: () => void; create: () => void; openAchievements: () => void;
}) {
  const { value, failed, retry } = progress;
  const week = value?.weekly;
  const earned = week ? weeklyChallenges.reduce((sum, rule) => sum + (week[rule.metric] >= rule.goal ? rule.xp : 0), 0) : 0;
  const totalXp = weeklyChallenges.reduce((sum, rule) => sum + rule.xp, 0);

  return <section className="screen challenges-screen">
    <header className="screen-heading"><div><h1>Challenges</h1>
      <p>{week ? weekDates.formatRange(new Date(week.startsAt), new Date(Date.parse(week.resetsAt) - 1)) + " · Riyadh time" : "Weekly goals for getting on court."}</p>
    </div>{week && <button className="button button-primary" type="button" onClick={browse}><CalendarDays size={17} /> Find Open Play</button>}</header>

    {restriction ? <p className="load-error" role="status">{restriction}</p> : loading || (playerId && !value && !failed)
      ? <p className="profile-empty" role="status">Loading your challenges…</p>
      : !playerId && <div className="form-panel challenge-join"><p>Set up your profile to track your XP and weekly streak.</p>
        <button className="button button-primary" type="button" onClick={create}>Get started</button></div>}
    {playerId && (failed || (value && !week)) && <div className="load-error" role="alert"><span>Your play progress couldn’t refresh.</span>
      <button type="button" className="text-link" onClick={retry}>Try again</button></div>}

    {week && <section className="weekly-streak" aria-labelledby="streak-heading">
      <div className="streak-icon"><Flame size={31} aria-hidden="true" /></div>
      <div className="streak-copy"><h2 id="streak-heading">Weekly play streak</h2><p><strong>{weekCount(week.streak)}</strong></p>
        <p>{week.games ? "You’ve played this week." : week.streak ? "Finish a hosted game this week to keep it going." : "Finish a hosted game this week to start a streak."}</p></div>
      <div className="streak-best"><span>Personal best</span><strong>{weekCount(week.bestStreak)}</strong></div>
    </section>}

    <section className="weekly-goals" aria-labelledby="weekly-goals-heading">
      <div className="section-heading"><div><h2 id="weekly-goals-heading"><Target size={21} /> This week’s goals</h2>
        <p>Resets Sunday at midnight in Riyadh.</p></div>{week && <strong className="challenge-xp">{earned}/{totalXp} bonus XP</strong>}</div>
      <ul className="challenge-list">{weeklyChallenges.map(({ id, title, description, metric, goal, xp }) => {
        const Icon = challengeIcons[id];
        const progress = week ? Math.min(week[metric], goal) : 0;
        const complete = progress === goal;
        return <li className={`challenge-card${complete ? " challenge-complete" : ""}`} key={id}>
          <span className={`challenge-icon challenge-${id}`}><Icon size={23} aria-hidden="true" /></span>
          <div className="challenge-copy"><h3>{title}</h3><p>{description}</p></div>
          <strong className="challenge-xp">{complete && <Check size={15} aria-hidden="true" />} +{xp} XP{complete && <span className="sr-only"> earned</span>}</strong>
          {week && <div className="challenge-progress"><progress aria-label={`${title} progress`} value={progress} max={goal} />
            <span>{complete ? "Complete" : `${progress}/${goal}`}</span></div>}
        </li>;
      })}</ul>
    </section>
    <button type="button" className="button button-secondary challenges-achievements" onClick={openAchievements}><Award size={18} /> View achievements</button>
  </section>;
}
