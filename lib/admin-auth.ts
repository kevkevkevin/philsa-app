import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/db/runtime-types";
import { accountPlayer, authConfig } from "./account";

export async function adminIdentity(db: Database, request: Request) {
  const token = request.headers.get("Cookie")?.match(/(?:^|;\s*)philsa_admin=([^;]+)/)?.[1];
  const config = authConfig();
  if (!token || !config) return null;
  const account = await accountPlayer(db, request);
  if (!account || account.moderation_status !== "approved") return null;
  const { data, error } = await createClient(config.url, config.key, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }).auth.getUser(token);
  if (error?.status && error.status >= 500) throw error;
  if (error || !data.user || data.user.id !== account.auth_subject || data.user.is_anonymous || data.user.app_metadata?.philsa_admin !== true) return null;
  return account.auth_subject;
}
