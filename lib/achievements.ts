export type AchievementProgress = {
  games: number;
  rankedWins: number;
  bestStreak: number;
  weeklySweeps: number;
  battleWins: number;
};

export const achievements = [
  { id: "first-serve", title: "First Serve", description: "Finish your first hosted game.", metric: "games", target: 1 },
  { id: "first-victory", title: "First Victory", description: "Win your first ranked match.", metric: "rankedWins", target: 1 },
  { id: "rally-regular", title: "Rally Regular", description: "Finish 10 hosted games.", metric: "games", target: 10 },
  { id: "on-fire", title: "On Fire", description: "Play four weeks in a row.", metric: "bestStreak", target: 4 },
  { id: "clean-sweep", title: "Clean Sweep", description: "Complete every challenge in the same week.", metric: "weeklySweeps", target: 1 },
  { id: "battle-champ", title: "Battle Champ", description: "Win a Points Battle with a confirmed result.", metric: "battleWins", target: 1 },
] as const satisfies ReadonlyArray<{ id: string; title: string; description: string; metric: keyof AchievementProgress; target: number }>;

export function achievementCollection(progress?: AchievementProgress | null) {
  return achievements.map((badge) => {
    const current = Math.min(progress?.[badge.metric] ?? 0, badge.target);
    return { ...badge, current, earned: current === badge.target };
  });
}

export function nextAchievement(progress: AchievementProgress) {
  return achievementCollection(progress).filter(({ earned }) => !earned)
    .sort((a, b) => b.current / b.target - a.current / a.target)[0] ?? null;
}
