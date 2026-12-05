"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LiveMatch, LiveMatchAction } from "@/lib/live-matches";

export function useLiveMatches(enabled: boolean, sessionId?: string, viewerId?: string) {
  const [matches, setMatches] = useState<LiveMatch[]>([]);
  const [scoreAccess, setScoreAccess] = useState<{ viewerId: string; sessions: string[] }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestNumber = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++requestNumber.current;
    try {
      const path = sessionId ? `/api/live-matches?session=${encodeURIComponent(sessionId)}` : "/api/live-matches";
      const response = await fetch(path, { cache: "no-store" });
      const data = await response.json() as { matches?: LiveMatch[]; scoringSessions?: string[]; error?: string };
      if (!response.ok || !data.matches) throw new Error(data.error || "Live scores could not be loaded.");
      if (request !== requestNumber.current) return;
      setMatches(data.matches);
      setScoreAccess(viewerId ? { viewerId, sessions: data.scoringSessions ?? [] } : undefined);
      setError("");
    } catch {
      if (request === requestNumber.current) setError("Live scores couldn’t refresh. Try again shortly.");
    } finally {
      if (request === requestNumber.current) setLoading(false);
    }
  }, [sessionId, viewerId]);

  useEffect(() => {
    if (!enabled) return;
    const refreshVisible = () => { if (!document.hidden) void refresh(); };
    void refresh();
    const interval = window.setInterval(refreshVisible, 3500);
    document.addEventListener("visibilitychange", refreshVisible);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshVisible);
    };
  }, [enabled, refresh]);

  async function change(sessionId: string, courtIndex: number, version: number, action: LiveMatchAction) {
    const response = await fetch("/api/live-matches", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...action, sessionId, courtIndex, version }),
    });
    const data = await response.json() as { match?: LiveMatch; error?: string };
    if (!response.ok || !data.match) {
      if (response.status === 403 || response.status === 409) await refresh();
      throw new Error(data.error || "The score could not be updated.");
    }
    const saved = data.match;
    requestNumber.current++;
    setMatches((current) => [saved, ...current.filter((match) => match.sessionId !== sessionId || match.courtIndex !== courtIndex)]);
    setLoading(false);
    setError("");
    return saved;
  }

  const scoringSessions = scoreAccess && scoreAccess.viewerId === viewerId ? scoreAccess.sessions : [];
  return { matches, scoringSessions, loading, error, refresh, change };
}
