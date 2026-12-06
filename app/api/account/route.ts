import { createClient } from "@supabase/supabase-js";
import { getDatabase } from "@/db/runtime";
import { authConfig, beginAccountSession, endAccountSession, setAdminToken } from "@/lib/account";
import { isAppJson, uuidPattern } from "@/lib/guest";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const headers = new Headers({ "Cache-Control": "no-store" });
  const fail = (error: string, status: number) => Response.json({ error }, { status, headers });
  if (!isAppJson(request)) return fail("Invalid request.", 403);
  const db = getDatabase();
  if (!db) return fail("Accounts are temporarily unavailable.", 503);
  const input = await request.json().catch(() => null) as Record<string, unknown> | null;
  try {
    if (input?.action === "logout") {
      await endAccountSession(db, request, headers);
      return Response.json({ signedIn: false }, { headers });
    }
    const config = authConfig();
    if (!config) return fail("Account sign-in is unavailable.", 503);
    const signup = input?.action === "signup";
    if (!signup && input?.action !== "login") return fail("Choose log in or sign up.", 400);
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    const password = typeof input.password === "string" ? input.password : "";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail("Enter a valid email address.", 400);
    if (!password || password.length > 72 || (signup && password.length < 8)) {
      return fail(signup ? "Use a password with 8 to 72 characters." : "Enter your password.", 400);
    }
    const auth = createClient(config.url, config.key, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    }).auth;
    const { data, error } = signup
      ? await auth.signUp({ email, password })
      : await auth.signInWithPassword({ email, password });
    if (error?.status === 429) return fail("Too many attempts. Wait a moment before trying again.", 429);
    if (error?.code === "user_already_exists" || error?.code === "email_exists") return fail("This email already has an account. Log in instead.", 409);
    if (error?.code === "weak_password") return fail("Choose a stronger password.", 400);
    if (error?.status && error.status >= 500) return fail("Account sign-in is temporarily unavailable.", 503);
    if (error || !data.user || !uuidPattern.test(data.user.id)) {
      return fail(signup ? "The account couldn’t be created. Check your email and password." : "The email or password is incorrect.", 401);
    }
    if (!data.session) return fail("This account could not be signed in. Try logging in.", 409);
    const admin = !data.user.is_anonymous && data.user.app_metadata?.philsa_admin === true;
    if (!await beginAccountSession(db, request, data.user.id, data.user.email ?? email, headers)) {
      return fail("This PHILSA account was deleted.", 403);
    }
    if (admin) setAdminToken(headers, request, data.session.access_token, Math.max(1, Math.min(data.session.expires_in, 3600)));
    else setAdminToken(headers, request);
    return Response.json({ signedIn: true }, { status: signup ? 201 : 200, headers });
  } catch {
    return fail("Account sign-in is temporarily unavailable.", 503);
  }
}
