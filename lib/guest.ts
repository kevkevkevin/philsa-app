export const uuidPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function readGuestIdentity(request: Request) {
  const key = request.headers.get("Cookie")?.match(/(?:^|;\s*)philsa_player=([^;]+)/)?.[1];
  return key && uuidPattern.test(key) ? key : undefined;
}

export function playerIdentity(request: Request) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const saved = readGuestIdentity(request);
  if (saved) return { key: saved, headers };
  const key = crypto.randomUUID();
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  headers.set("Set-Cookie", `philsa_player=${key}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure}`);
  return { key, headers };
}

export function isAppJson(request: Request) {
  const origin = request.headers.get("Origin");
  return (!origin || origin === new URL(request.url).origin) &&
    request.headers.get("Content-Type")?.startsWith("application/json");
}
