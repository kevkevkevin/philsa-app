"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { makeUsername, playerFields, type Club, type ClubJoinPolicy, type ClubJoinRequest, type ClubRegistration, type ClubRoster, type MatchResult, type Player, type PlayerFields } from "@/lib/players";
import type { PlayerStatus } from "@/lib/moderation";
import { playerPhotoPath } from "@/lib/player-photo";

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
  const revision = useRef(0);
  const { player, authEnabled, signedIn } = state;

  const load = useCallback(async () => {
    const current = ++revision.current;
    const data = await request<PlayerData>(playerPath);
    const allowed = data.signedIn && await request<{ allowed: boolean }>("/api/admin?section=access").then((reply) => reply.allowed, () => false);
    if (current === revision.current) { setState(data); setAdmin(allowed); }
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

  const reloadClubs = useCallback(async () => {
    try { await load(); setClubError(""); }
    catch { setClubError("The club directory couldn’t be loaded. Try again shortly."); }
  }, [load]);

  async function authenticate(action: AccountAction, credentials?: { email: string; password: string }) {
    const result = await request<{ signedIn: boolean }>("/api/account", { action, ...credentials });
    revision.current++;
    setProfileError("");
    setAdmin(false);
    if (!result.signedIn) setState((previous) => ({ ...previous, player: null, signedIn: false, status: null,
      clubs: previous.clubs.filter((club) => !club.status || club.status === "approved")
        .map((club) => ({ ...club, owned: false, managesMembership: false, membershipRequests: 0 })) }));
    const updated = await reloadPlayer();
    return { player: updated?.player ?? null, signedIn: result.signedIn };
  }

  async function savePlayer(values: Omit<PlayerFields, "username"> & { username?: string }) {
    const fields = playerFields({ ...values, username: values.username ?? makeUsername(values.display_name) });
    const { player: saved } = await request<{ player: Player }>(playerPath, { action: "save", input: fields });
    revision.current++;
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

  async function setPlayerPhoto(id: string, image: Blob | null) {
    const response = await fetch(`${playerPhotoPath}?player=${encodeURIComponent(id)}`, image ? {
      method: "POST", headers: { "Content-Type": image.type }, body: image,
    } : { method: "DELETE" });
    const data = await response.json().catch(() => null) as { photoUrl?: string | null; error?: string } | null;
    if (!response.ok || data?.photoUrl === undefined) throw new Error(data?.error || "Your profile photo couldn’t be saved.");
    revision.current++;
    setState((previous) => previous.player?.id === id ? { ...previous, player: { ...previous.player, photoUrl: data.photoUrl } } : previous);
  }

  async function registerClub(input: ClubRegistration) {
    if (!player) throw new Error("Create your player profile before registering a club.");
    const { club } = await request<{ club: Club }>(playerPath, { action: "club", input });
    setState((previous) => ({ ...previous, clubs: [...previous.clubs, club].sort((a, b) => a.name.localeCompare(b.name)) }));
    return club;
  }

  async function cancelClubRequest(id: string) {
    try { await changeClubMembership(id, { action: "cancel" }); }
    finally { await reloadClubs(); }
  }

  return { ...state, admin, loading, canCreateProfile: !loading && !profileError && state.status !== "banned" && (!authEnabled || signedIn), profileError, clubError,
    reloadPlayer, reloadClubs, savePlayer, registerClub, uploadBanner, setPlayerPhoto, authenticate, cancelClubRequest };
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

export function loadClubRequests(id: string, offset: number, signal?: AbortSignal) {
  return request<{ policy: ClubJoinPolicy; requests: ClubJoinRequest[]; nextOffset: number | null }>(
    `/api/club-membership?club=${encodeURIComponent(id)}&offset=${offset}`, undefined, signal);
}

type MembershipChange = { action: "cancel" } | { action: "policy"; policy: ClubJoinPolicy }
  | { action: "review"; playerId: string; requestedAt: string; decision: "approve" | "decline" };

export function changeClubMembership(id: string, change: MembershipChange) {
  return request<{ saved: boolean }>(`/api/club-membership?club=${encodeURIComponent(id)}`, change);
}
