"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { BattleInvite, BattleOffer, BattleResponse } from "@/lib/points-battles";

type BattleInbox = { balance: number; xp: number; invitations: BattleInvite[] };

export function usePointsBattles(viewerId?: string) {
  const [data, setData] = useState<BattleInbox & { viewerId: string }>();
  const [failedViewer, setFailedViewer] = useState<string>();
  const requests = useRef({ revision: 0 });
  const refresh = useCallback(async () => {
    if (!viewerId) return;
    const state = requests.current;
    const request = ++state.revision;
    try {
      const response = await fetch("/api/points-battles", { cache: "no-store" });
      const next = await response.json() as BattleInbox;
      if (!response.ok) throw new Error("Couldn’t load invitations");
      if (request === state.revision) { setData({ ...next, viewerId }); setFailedViewer(undefined); }
    } catch { if (request === state.revision) setFailedViewer(viewerId); }
  }, [viewerId]);

  useEffect(() => {
    if (!viewerId) return;
    const visible = () => { if (!document.hidden) void refresh(); };
    const state = requests.current;
    const initial = window.setTimeout(visible, 0);
    const timer = window.setInterval(visible, 6000);
    document.addEventListener("visibilitychange", visible);
    return () => {
      state.revision++;
      window.clearTimeout(initial);
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [refresh, viewerId]);

  async function change(body: BattleOffer | BattleResponse) {
    const response = await fetch("/api/points-battles", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const result = await response.json() as { error?: string };
    await refresh();
    if (!response.ok) throw new Error(result.error || "The invitation couldn’t be updated.");
  }

  const current = data?.viewerId === viewerId ? data : undefined;
  const incoming = current?.invitations.filter((invite) => invite.status === "offered" && invite.players.some((player) => player.isYou && !player.accepted)) ?? [];
  return { current, incoming, failed: !!viewerId && failedViewer === viewerId, refresh, change };
}
