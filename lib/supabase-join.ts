import { createClient } from "@supabase/supabase-js";
import { supabaseUrl, supabasePublishableKey } from "./supabase";
import type { Player } from "./players";

export async function linkedJoinProfile(request: Request) {
  const token = request.headers.get("Authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token || !supabaseUrl || !supabasePublishableKey) return null;
  const db = createClient(supabaseUrl, supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: { user } } = await db.auth.getUser(token);
  if (!user) return null;
  const { data, error } = await db.from("philsa_profiles").select("id,display_name,avatar,skill_level")
    .eq("id", user.id).maybeSingle<Pick<Player, "id" | "display_name" | "avatar" | "skill_level">>();
  if (error) throw new Error("The player profile couldn’t be verified.");
  return data;
}
