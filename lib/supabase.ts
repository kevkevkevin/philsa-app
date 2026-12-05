import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const supabaseConfigured = Boolean(supabaseUrl && supabasePublishableKey);
let browserClient: SupabaseClient | undefined;

export function playerDatabase() {
  if (!supabaseUrl || !supabasePublishableKey) throw new Error("Supabase is not configured.");
  return browserClient ??= createClient(supabaseUrl, supabasePublishableKey, {
    auth: { storageKey: "philsa.supabase.auth.v1" },
  });
}

export async function guestSignupEnabled() {
  if (!supabaseUrl || !supabasePublishableKey) return false;
  try {
    const response = await fetch(`${supabaseUrl}/auth/v1/settings`, {
      headers: { apikey: supabasePublishableKey }, cache: "no-store", signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return false;
    const settings = await response.json() as { external?: { anonymous_users?: boolean }; disable_signup?: boolean };
    return settings.external?.anonymous_users === true && settings.disable_signup !== true;
  } catch {
    return false;
  }
}
