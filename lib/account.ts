import type { Database } from "@/db/runtime-types";
import { playerIdentity, readGuestIdentity } from "./guest";
import type { PlayerStatus } from "./moderation";

const sessionSeconds = 30 * 24 * 60 * 60;
const tokenPattern = /^[a-f0-9]{64}$/;

export function authConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_PUBLISHABLE_KEY;
  return url && key ? { url, key } : null;
}

function readSessionToken(request: Request) {
  const token = request.headers.get("Cookie")?.match(/(?:^|;\s*)philsa_session=([^;]+)/)?.[1];
  return token && tokenPattern.test(token) ? token : null;
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hash(token: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token))));
}

function setCookie(headers: Headers, request: Request, name: string, value: string, maxAge: number, path = "/") {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  headers.append("Set-Cookie", `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}

export function setAdminToken(headers: Headers, request: Request, token = "", ttl = 0) {
  setCookie(headers, request, "philsa_admin", token, ttl, "/api/admin");
}

export async function accountPlayer(db: Database, request: Request) {
  const token = readSessionToken(request);
  if (!token) return null;
  return db.prepare(`SELECT a.player_key, a.auth_subject, a.moderation_status FROM philsa_account_sessions s
    JOIN philsa_accounts a ON a.player_key = s.player_key WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(await hash(token), new Date().toISOString()).first<{ player_key: string; auth_subject: string; moderation_status: PlayerStatus }>();
}

export async function sessionPlayer(db: Database, request: Request, createGuest = false) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const account = await accountPlayer(db, request);
  const guestState = { accountKey: undefined, status: null, signedIn: false } as const;
  if (account) return { key: account.moderation_status === "approved" ? account.player_key : undefined,
    accountKey: account.player_key, status: account.moderation_status, signedIn: true, headers };
  if (authConfig()) return { key: undefined, headers, ...guestState };

  const key = readGuestIdentity(request);
  if (key && await db.prepare("SELECT 1 FROM philsa_accounts WHERE player_key = ?").bind(key).first()) {
    return { key: undefined, headers, ...guestState };
  }
  return { ...(createGuest ? playerIdentity(request) : { key, headers }), ...guestState };
}

export async function beginAccountSession(db: Database, request: Request, subject: string, email: string, admin: boolean, headers: Headers) {
  const now = new Date();
  const created = now.toISOString();
  const expires = new Date(now.getTime() + sessionSeconds * 1000).toISOString();
  const guest = readGuestIdentity(request) ?? null;
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previous = readSessionToken(request);
  const [tokenHash, previousHash] = await Promise.all([hash(token), previous ? hash(previous) : null]);
  await db.batch([
    db.prepare(`
      INSERT INTO philsa_accounts (auth_subject, player_key, created_at, email, moderation_status)
      VALUES (?, CASE WHEN ? IS NOT NULL AND NOT EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = ?)
        THEN ? ELSE ? END, ?, ?, CASE WHEN ? = 1 OR (? IS NOT NULL AND
        EXISTS (SELECT 1 FROM philsa_guest_profiles WHERE player_key = ?) AND
        NOT EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = ?)) THEN 'approved' ELSE 'pending' END)
      ON CONFLICT(auth_subject) DO UPDATE SET email = excluded.email,
        moderation_status = CASE WHEN ? = 1 AND philsa_accounts.moderation_status = 'pending' THEN 'approved' ELSE philsa_accounts.moderation_status END
    `).bind(subject, guest, guest, guest, crypto.randomUUID(), created, email, Number(admin), guest, guest, guest, Number(admin)),
    db.prepare(`INSERT INTO philsa_account_sessions (token_hash, player_key, expires_at)
      SELECT ?, player_key, ? FROM philsa_accounts WHERE auth_subject = ?`).bind(tokenHash, expires, subject),
    db.prepare("DELETE FROM philsa_account_sessions WHERE expires_at <= ? OR token_hash = ?").bind(created, previousHash),
  ]);
  setCookie(headers, request, "philsa_session", token, sessionSeconds);
  if (guest) setCookie(headers, request, "philsa_player", "", 0);
}

export async function endAccountSession(db: Database, request: Request, headers: Headers) {
  const token = readSessionToken(request);
  if (token) await db.prepare("DELETE FROM philsa_account_sessions WHERE token_hash = ?").bind(await hash(token)).run();
  setCookie(headers, request, "philsa_session", "", 0);
  setCookie(headers, request, "philsa_player", "", 0);
  setAdminToken(headers, request);
}
