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
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
    });

    if (error) {
      return Response.json(
        { error: error.message || "Failed to resend confirmation email", code: "RESEND_FAILED" },
        { status: 400 },
      );
    }

    return Response.json({
      message: "Confirmation email resent successfully. Please check your inbox and spam folder.",
    });
  } catch (error) {
    return jsonError(error);
  }
}
