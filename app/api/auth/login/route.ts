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
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return Response.json({ error: "Supabase authentication is not configured", code: "AUTH_NOT_CONFIGURED" }, { status: 503 });
    }

    const supabase = createClient(url, anonKey, { auth: { persistSession: false } });
    let { data, error } = await supabase.auth.signInWithPassword({ email, password });

    if (error?.message?.toLowerCase().includes("email not confirmed")) {
      try {
        const { getServiceClient } = await import("@/lib/supabase/server");
        const adminClient = getServiceClient();
        const { data: usersList } = await adminClient.auth.admin.listUsers();
        const targetUser = usersList?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
        if (targetUser) {
          await adminClient.auth.admin.updateUserById(targetUser.id, { email_confirm: true });
          const retrySignIn = await supabase.auth.signInWithPassword({ email, password });
          if (retrySignIn.data?.session) {
            data = retrySignIn.data;
            error = null;
          }
        }
      } catch {
        // Fall back to normal handling if admin lookup fails
      }
    }

    if (error || !data.session) {
      const isUnconfirmed = error?.message?.toLowerCase().includes("email not confirmed");
      return Response.json(
        {
          error: isUnconfirmed
            ? "Your email address has not been confirmed yet. Please verify your email using the link sent to your inbox, or request a new confirmation email below."
            : error?.message || "Invalid email or password",
          code: isUnconfirmed ? "EMAIL_NOT_CONFIRMED" : "UNAUTHENTICATED",
          requiresEmailConfirmation: Boolean(isUnconfirmed),
          email,
        },
        { status: 401 },
      );
    }

    const cookieStore = await cookies();
    cookieStore.set(AUTH_COOKIE_NAME, data.session.access_token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: data.session.expires_in,
    });

    // Ensure this user has a shop provisioned (handles accounts created before shop provisioning)
    let shopData: { id: string; name: string } | null = null;
    try {
      const userClient = createClient(url, anonKey, {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${data.session.access_token}` } },
      });
      const existingShopRes = await userClient
        .from("shops")
        .select("id, name")
        .eq("owner_id", data.user.id)
        .maybeSingle();

      if (existingShopRes.data) {
        shopData = existingShopRes.data;
      } else {
        // Auto-provision shop for confirmed user if it was not created previously
        const defaultName = (data.user.email?.split("@")[0] || "My Store") + " Store";
        const insertRes = await userClient
          .from("shops")
          .insert({
            owner_id: data.user.id,
            name: defaultName,
          })
          .select("id, name")
          .single();

        if (insertRes.data) {
          shopData = insertRes.data;
          await userClient.from("store_settings").insert({
            shop_id: shopData.id,
            store_name: defaultName,
          });
        }
      }
    } catch {
      // Continue even if shop auto-provision encounters an issue; resolveSession will handle context
    }

    return Response.json({
      user: { id: data.user.id, email: data.user.email },
      shop: shopData,
      token: data.session.access_token,
    });
  } catch (error) {
    return jsonError(error);
  }
}
