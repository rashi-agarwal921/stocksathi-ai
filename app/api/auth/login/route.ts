import { cookies } from "next/headers";
import { jsonError, readJson } from "@/lib/http";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";
import { persistenceMode } from "@/lib/store/repository";
import { createClient } from "@supabase/supabase-js";
import { LOCAL_DEMO_SHOP_ID } from "@/lib/store/seed";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");

    if (!email || !password) {
      return Response.json({ error: "Email and password are required", code: "INVALID_CREDENTIALS" }, { status: 400 });
    }

    // 1. Local Persistence Mode
    if (persistenceMode() === "local") {
      // In local mode, accept demo sign-in and set local session cookie
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, "local-demo-token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7, // 7 days
      });

      return Response.json({
        user: { id: "local-dev-user", email },
        shop: { id: LOCAL_DEMO_SHOP_ID, name: "StockSathi Local Store", isDemo: true },
        message: "Signed in to local development store",
      });
    }

    // 2. Supabase Production Mode
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return Response.json({ error: "Supabase authentication is not configured", code: "AUTH_NOT_CONFIGURED" }, { status: 503 });
    }

    const supabase = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error || !data.session) {
      return Response.json({ error: error?.message || "Invalid email or password", code: "UNAUTHENTICATED" }, { status: 401 });
    }

    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE_NAME, data.session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: data.session.expires_in,
    });

    return Response.json({
      user: { id: data.user.id, email: data.user.email },
      token: data.session.access_token,
    });
  } catch (error) {
    return jsonError(error);
  }
}
