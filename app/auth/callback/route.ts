import { type EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const token_hash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/";

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!url || !anonKey) {
    const errorUrl = new URL("/login?error=auth_not_configured", request.url);
    return NextResponse.redirect(errorUrl);
  }

  const supabase = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Flow A: verifyOtp via token_hash (standard for Supabase email confirmation links)
  if (token_hash && type) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash,
    });

    if (!error && data.session) {
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, data.session.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: data.session.expires_in,
      });

      const successUrl = new URL(next, request.url);
      return NextResponse.redirect(successUrl);
    }
  }

  // Flow B: exchangeCodeForSession if PKCE code is provided
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.session) {
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, data.session.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: data.session.expires_in,
      });

      const successUrl = new URL(next, request.url);
      return NextResponse.redirect(successUrl);
    }
  }

  // Fallback: If verification fails or parameters are invalid, redirect to login with a clear notification
  const loginUrl = new URL("/login?confirmed=true", request.url);
  return NextResponse.redirect(loginUrl);
}
