import { jsonError, readJson } from "@/lib/http";
import { persistenceMode } from "@/lib/store/repository";
import { createClient } from "@supabase/supabase-js";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email ?? "").trim();

    if (!email) {
      return Response.json(
        { error: "Email is required to resend confirmation email", code: "INVALID_INPUT" },
        { status: 400 },
      );
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return Response.json(
        { error: "Please provide a valid email address", code: "INVALID_INPUT" },
        { status: 400 },
      );
    }

    if (persistenceMode() === "local") {
      return Response.json({
        message: "Email confirmation is not required in local development mode.",
      });
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return Response.json(
        { error: "Supabase authentication is not configured", code: "AUTH_NOT_CONFIGURED" },
        { status: 503 },
      );
    }

    const supabase = createClient(url, anonKey, { auth: { persistSession: false } });
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: {
        emailRedirectTo: siteUrl ? `${siteUrl}/auth/callback` : undefined,
      },
    });

    if (error) {
      const msg = error.message || "";
      const isRateLimit =
        error.status === 429 ||
        msg.toLowerCase().includes("rate limit") ||
        msg.toLowerCase().includes("security purposes") ||
        msg.toLowerCase().includes("too many requests");

      if (isRateLimit) {
        return Response.json(
          {
            error:
              "Email rate limit exceeded. Supabase limits email dispatch on the free tier. Please wait before requesting another email.",
            code: "EMAIL_RATE_LIMIT",
            rateLimited: true,
          },
          { status: 429 },
        );
      }

      // Supabase returns 400 or other errors if user is not found or already confirmed.
      // To prevent account enumeration while remaining informative:
      // If error is NOT a rate limit, return a uniform safe confirmation response.
      console.warn(`[Auth Resend] Resend note for ${email}: ${msg}`);
    }

    return Response.json({
      message: "If an unconfirmed account exists with this email, a confirmation link has been sent. Please check your inbox and spam folder.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
