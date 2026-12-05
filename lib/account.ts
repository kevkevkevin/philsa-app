import type { Database } from "@/db/runtime-types";
import { playerIdentity, readGuestIdentity } from "./guest";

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

function setCookie(headers: Headers, request: Request, name: string, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  headers.append("Set-Cookie", `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`);
}

export async function accountPlayer(db: Database, request: Request) {
  const token = readSessionToken(request);
  if (!token) return null;
  return db.prepare("SELECT player_key FROM philsa_account_sessions WHERE token_hash = ? AND expires_at > ?")
    .bind(await hash(token), new Date().toISOString()).first<{ player_key: string }>();
}

export async function sessionPlayer(db: Database, request: Request, createGuest = false) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const account = await accountPlayer(db, request);
  if (account) return { key: account.player_key, signedIn: true, headers };
  if (authConfig()) return { key: undefined, signedIn: false, headers };

  const key = readGuestIdentity(request);
  if (key && await db.prepare("SELECT 1 FROM philsa_accounts WHERE player_key = ?").bind(key).first()) {
    return { key: undefined, signedIn: false, headers };
  }
  return { ...(createGuest ? playerIdentity(request) : { key, headers }), signedIn: false };
}

export async function beginAccountSession(db: Database, request: Request, subject: string, headers: Headers) {
  const now = new Date();
  const created = now.toISOString();
  const expires = new Date(now.getTime() + sessionSeconds * 1000).toISOString();
  const guest = readGuestIdentity(request) ?? null;
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const previous = readSessionToken(request);
  const [tokenHash, previousHash] = await Promise.all([hash(token), previous ? hash(previous) : null]);
  await db.batch([
    db.prepare(`
      INSERT INTO philsa_accounts (auth_subject, player_key, created_at)
      VALUES (?, CASE WHEN ? IS NOT NULL AND NOT EXISTS (SELECT 1 FROM philsa_accounts WHERE player_key = ?)
        THEN ? ELSE ? END, ?)
      ON CONFLICT(auth_subject) DO NOTHING
    `).bind(subject, guest, guest, guest, crypto.randomUUID(), created),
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
}
