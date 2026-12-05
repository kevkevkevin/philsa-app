"use client";

import { useCallback, useEffect, useState } from "react";
import { makeUsername, playerFields, type Club, type MatchResult, type Player, type PlayerFields } from "@/lib/players";
import { guestSignupEnabled, playerDatabase, supabaseConfigured } from "@/lib/supabase";

const profileColumns = "id,display_name,username,skill_level,city,club_id,avatar";
const clubColumns = "id,name,city,description,website";
const historyColumns = "id,session_id,venue,court,team_a,team_b,score_a,score_b,target,first_server,first_receiver,played_at";
export const matchesPerPage = 12;
type Storage = "guest" | "supabase";

async function guestRequest<T>(path = "", body?: unknown): Promise<T> {
  const response = await fetch("/api/guest-profile" + path, body ? {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  } : { cache: "no-store" });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "Player data couldn’t be loaded.");
  return data;
}

export function usePlayerData() {
  const [player, setPlayer] = useState<Player | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [loading, setLoading] = useState(true);
  const [mode, setMode] = useState<Storage>("guest");
  const [profileError, setProfileError] = useState("");
  const [clubError, setClubError] = useState("");

  const reloadClubs = useCallback(async (storage: Storage) => {
    try {
      if (storage === "guest") {
        const data = await guestRequest<{ clubs: Club[] }>();
        setClubs(data.clubs);
      } else {
        const { data, error } = await playerDatabase().from("philsa_clubs").select(clubColumns).order("name").order("city").limit(500);
        if (error) throw error;
        setClubs(data as Club[]);
      }
      setClubError("");
    } catch { setClubError("The club directory couldn’t be loaded. Try again shortly."); }
  }, []);

  const reloadPlayer = useCallback(async () => {
    setLoading(true);
    setProfileError("");
    try {
      const db = supabaseConfigured ? playerDatabase() : null;
      const auth = await db?.auth.getSession();
      if (auth?.error) throw auth.error;
      const session = auth?.data.session;
      if (db && session) {
        setMode("supabase");
        const { data, error } = await db.from("philsa_profiles").select(profileColumns).eq("id", session.user.id).maybeSingle();
        if (error) throw error;
        const local = await guestRequest<{ preferences: Pick<PlayerFields, "match_category"> | null }>().catch(() => null);
        setPlayer(data ? { ...data as Player, match_category: local?.preferences?.match_category ?? null } : null);
        await reloadClubs("supabase");
        return;
      }
      const guest = await guestRequest<{ player: Player | null; clubs: Club[] }>();
      if (!guest.player && await guestSignupEnabled()) {
        setMode("supabase");
        setPlayer(null);
        await reloadClubs("supabase");
        return;
      }
      setMode("guest");
      setPlayer(guest.player);
      setClubs(guest.clubs);
      setClubError("");
    } catch {
      setProfileError("Your player profile couldn’t be loaded. Try again shortly.");
    } finally { setLoading(false); }
  }, [reloadClubs]);

  useEffect(() => { void reloadPlayer(); }, [reloadPlayer]);

  async function savePlayer(values: Omit<PlayerFields, "username"> & { username?: string }) {
    const fields = playerFields({ ...values, username: values.username ?? makeUsername(values.display_name) });
    if (mode === "guest") {
      const { player: saved } = await guestRequest<{ player: Player }>("", { action: "save", input: fields });
      setPlayer(saved);
      return saved;
    }

    const db = playerDatabase();
    const current = await db.auth.getSession();
    if (current.error) throw new Error("Your sign-in couldn’t be restored. Try again.");
    if (!current.data.session) {
      const { error } = await db.auth.signInAnonymously();
      if (error) {
        if (error.code === "anonymous_provider_disabled") throw new Error("Reload PHILSA to create a guest profile.");
        throw new Error(error.message);
      }
    }
    const { match_category, ...providerFields } = fields;
    const result = player
      ? await db.from("philsa_profiles").update(providerFields).eq("id", player.id).select(profileColumns).single()
      : await db.from("philsa_profiles").insert(providerFields).select(profileColumns).single();
    if (result.error?.code === "23505") throw new Error("That username is already taken. Choose another one.");
    if (result.error?.code === "23503") throw new Error("That club is unavailable. Choose another club or skip this field.");
    if (result.error) throw new Error("Your profile couldn’t be saved. Try again shortly.");
    const saved = { ...result.data as Player, match_category };
    setPlayer(saved);
    await guestRequest("", { action: "preferences", input: { skill_level: saved.skill_level, match_category } });
    return saved;
  }

  async function uploadBanner(clubId: string, file: File) {
    const response = await fetch(`/api/club-banner?club=${encodeURIComponent(clubId)}`, {
      method: "POST", headers: { "Content-Type": file.type }, body: file,
    });
    const data = await response.json() as { bannerUrl?: string; error?: string };
    if (!response.ok || !data.bannerUrl) throw new Error(data.error || "The banner couldn’t be uploaded.");
    setClubs((current) => current.map((club) => club.id === clubId ? { ...club, bannerUrl: data.bannerUrl } : club));
    return data.bannerUrl;
  }

  async function publishMatchPreferences() {
    if (mode === "supabase" && player) {
      await guestRequest("", { action: "preferences", input: { skill_level: player.skill_level, match_category: player.match_category } });
    }
  }

  async function joinAuthorization() {
    if (mode !== "supabase") return undefined;
    const { data, error } = await playerDatabase().auth.getSession();
    if (error || !data.session) throw new Error("Your player session expired. Reopen your profile and try again.");
    return `Bearer ${data.session.access_token}`;
  }

  async function registerClub(input: Omit<Club, "id">) {
    if (!player) throw new Error("Create your player profile before registering a club.");
    const name = input.name.trim();
    const city = input.city.trim();
    const description = input.description.trim();
    const website = input.website?.trim() || null;
    if (name.length < 2 || name.length > 70) throw new Error("Enter a club name with 2 to 70 characters.");
    if (city.length < 2 || city.length > 60) throw new Error("Enter the club’s city in Saudi Arabia.");
    if (website) {
      const url = URL.canParse(website) && new URL(website);
      if (!url || url.protocol !== "https:" || url.username || url.password || website.length > 500) {
        throw new Error("Use an HTTPS website link.");
      }
    }
    const fields = { name, city, description, website };
    let saved: Club;
    if (mode === "guest") {
      const data = await guestRequest<{ club: Club }>("", { action: "club", input: fields });
      saved = data.club;
    } else {
      const { data, error } = await playerDatabase().from("philsa_clubs").insert(fields).select(clubColumns).single();
      if (error?.code === "23505") throw new Error("A club with that name is already listed in this city.");
      if (error) throw new Error("Your club couldn’t be registered. Try again shortly.");
      saved = data as Club;
    }
    setClubs((current) => [...current, saved].sort((a, b) => a.name.localeCompare(b.name)));
    return saved;
  }

  return { player, clubs, loading, canCreateProfile: !loading && !profileError, profileError, clubError,
    reloadPlayer, reloadClubs: () => reloadClubs(mode), savePlayer, registerClub, uploadBanner, publishMatchPreferences, joinAuthorization };
}

export async function loadMatchHistory(playerId: string, offset: number) {
  const db = supabaseConfigured ? playerDatabase() : null;
  const auth = await db?.auth.getSession();
  if (!db || !auth?.data.session) {
    const { history } = await guestRequest<{ history: MatchResult[] }>(`?offset=${offset}`);
    return { items: history.slice(0, matchesPerPage), more: history.length > matchesPerPage };
  }
  const { data, error } = await db.from("philsa_match_history").select(historyColumns)
    .eq("player_id", playerId).order("played_at", { ascending: false }).order("id", { ascending: false })
    .range(offset, offset + matchesPerPage);
  if (error) throw new Error("Match history couldn’t be loaded. Try again shortly.");
  return { items: (data as MatchResult[]).slice(0, matchesPerPage), more: data.length > matchesPerPage };
}

export async function recordMatch(result: MatchResult) {
  const db = supabaseConfigured ? playerDatabase() : null;
  const auth = await db?.auth.getSession();
  if (!db || !auth?.data.session) {
    await guestRequest("", { action: "record_match", input: result });
    return;
  }
  const { error } = await db.from("philsa_match_history")
    .upsert(result, { onConflict: "player_id,id", ignoreDuplicates: true });
  if (error) throw new Error("This match couldn’t be saved. Try again shortly.");
}
