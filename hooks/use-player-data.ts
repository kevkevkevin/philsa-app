"use client";

import { useCallback, useEffect, useState } from "react";
import { makeUsername, playerFields, type Club, type ClubRoster, type MatchResult, type Player, type PlayerFields } from "@/lib/players";
import type { PlayerStatus } from "@/lib/moderation";

const matchesPerPage = 12;
export type AccountAction = "signup" | "login" | "logout";
type PlayerData = { player: Player | null; clubs: Club[]; signedIn: boolean; authEnabled: boolean; status: PlayerStatus | null };
const emptyData: PlayerData = { player: null, clubs: [], signedIn: false, authEnabled: false, status: null };

async function request<T>(path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store", signal });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (!response.ok || !data) throw new Error(data?.error || "Player data couldn’t be loaded. Try again shortly.");
  return data;
}

const playerPath = "/api/guest-profile";

export function usePlayerData() {
  const [state, setState] = useState<PlayerData>(emptyData);
  const [loading, setLoading] = useState(true);
  const [profileError, setProfileError] = useState("");
  const [clubError, setClubError] = useState("");
  const [admin, setAdmin] = useState(false);
  const { player, authEnabled, signedIn } = state;

  const load = useCallback(async () => {
    const data = await request<PlayerData>(playerPath);
    setState(data);
    setAdmin(data.signedIn && await request<{ allowed: boolean }>("/api/admin?section=access").then((reply) => reply.allowed, () => false));
    return data;
  }, []);

  const reloadPlayer = useCallback(async () => {
    setLoading(true);
    setProfileError("");
    try { return await load(); }
    catch { setProfileError("Your player profile couldn’t be loaded. Try again shortly."); }
    finally { setLoading(false); }
  }, [load]);

  useEffect(() => { void reloadPlayer(); }, [reloadPlayer]);

  async function reloadClubs() {
    try { await load(); setClubError(""); }
    catch { setClubError("The club directory couldn’t be loaded. Try again shortly."); }
  }

  async function authenticate(action: AccountAction, credentials?: { email: string; password: string }) {
    const result = await request<{ signedIn: boolean }>("/api/account", { action, ...credentials });
    setProfileError("");
    setAdmin(false);
    if (!result.signedIn) setState((previous) => ({ ...previous, player: null, signedIn: false, status: null,
      clubs: previous.clubs.filter((club) => !club.status || club.status === "approved").map((club) => ({ ...club, owned: false })) }));
    const updated = await reloadPlayer();
    return { player: updated?.player ?? null, signedIn: result.signedIn };
  }

  async function savePlayer(values: Omit<PlayerFields, "username"> & { username?: string }) {
    const fields = playerFields({ ...values, username: values.username ?? makeUsername(values.display_name) });
    const { player: saved } = await request<{ player: Player }>(playerPath, { action: "save", input: fields });
    setState((previous) => ({ ...previous, player: saved }));
    return saved;
  }

  async function uploadBanner(clubId: string, file: File) {
    const response = await fetch(`/api/club-banner?club=${encodeURIComponent(clubId)}`, {
      method: "POST", headers: { "Content-Type": file.type }, body: file,
    });
    const data = await response.json() as { bannerUrl?: string; error?: string };
    if (!response.ok || !data.bannerUrl) throw new Error(data.error || "The banner couldn’t be uploaded.");
    setState((previous) => ({ ...previous, clubs: previous.clubs.map((club) => club.id === clubId ? { ...club, bannerUrl: data.bannerUrl } : club) }));
    return data.bannerUrl;
  }

  async function registerClub(input: Omit<Club, "id">) {
    if (!player) throw new Error("Create your player profile before registering a club.");
    const { club } = await request<{ club: Club }>(playerPath, { action: "club", input });
    setState((previous) => ({ ...previous, clubs: [...previous.clubs, club].sort((a, b) => a.name.localeCompare(b.name)) }));
    return club;
  }

  return { ...state, admin, loading, canCreateProfile: !loading && !profileError && state.status !== "banned" && (!authEnabled || signedIn), profileError, clubError,
    reloadPlayer, reloadClubs, savePlayer, registerClub, uploadBanner, authenticate };
}

export async function loadMatchHistory(offset: number) {
  const { history } = await request<{ history: MatchResult[] }>(`${playerPath}?offset=${offset}`);
  return { items: history.slice(0, matchesPerPage), more: history.length > matchesPerPage };
}

export async function recordMatch(result: MatchResult) {
  await request(playerPath, { action: "record_match", input: result });
}

export function loadClubRoster(id: string, offset: number, signal?: AbortSignal) {
  return request<ClubRoster>(`/api/club-profile?club=${encodeURIComponent(id)}&offset=${offset}`, undefined, signal);
}

export function setClubChairman(id: string, chairmanId: string | null) {
  return request<{ saved: boolean }>(`/api/club-profile?club=${encodeURIComponent(id)}`, { chairmanId });
}
