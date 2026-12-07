"use client";

import { useEffect, useState } from "react";
import type { PersonalProgress } from "@/lib/leaderboard";

export type PersonalProgressState = { value?: PersonalProgress; failed?: boolean; retry: () => void };

export function usePersonalProgress(playerId: string | undefined, scoreRevision: string): PersonalProgressState {
  const [snapshot, setSnapshot] = useState<{ playerId: string; value?: PersonalProgress; failed?: boolean }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!playerId) return;
    const id = playerId;
    let controller: AbortController | undefined;
    let resetTimer: number | undefined;

    async function load() {
      window.clearTimeout(resetTimer);
      controller?.abort();
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/leaderboard?me", { signal: request.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Progress unavailable");
        const value = await response.json() as PersonalProgress;
        if (request.signal.aborted) return;
        setSnapshot({ playerId: id, value: value.me?.id === id ? value : { me: null, weekly: null, achievements: null } });
        if (value.weekly) {
          const delay = Date.parse(value.weekly.resetsAt) - Date.now();
          if (delay > 0) resetTimer = window.setTimeout(refreshVisible, delay + 250);
        }
      } catch {
        if (!request.signal.aborted) setSnapshot((previous) => ({
          playerId: id, value: previous?.playerId === id ? previous.value : undefined, failed: true,
        }));
      }
    }

    function refreshVisible() { if (!document.hidden) void load(); }
    void load();
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      controller?.abort();
      window.clearTimeout(resetTimer);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [playerId, scoreRevision, attempt]);

  const current = snapshot?.playerId === playerId ? snapshot : undefined;
  return { value: current?.value, failed: current?.failed, retry: () => setAttempt((previous) => previous + 1) };
}
