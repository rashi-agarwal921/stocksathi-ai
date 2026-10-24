import { cookies } from "next/headers";
import { jsonError, readJson } from "@/lib/http";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";
import { persistenceMode } from "@/lib/store/repository";
import { createClient } from "@supabase/supabase-js";
import { getServiceClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  try {
    const body = await readJson(request);
    const email = String(body.email ?? "").trim();
    const password = String(body.password ?? "");
    const shopName = String(body.shopName ?? "").trim();

    if (!email || !password || !shopName) {
      return Response.json(
        { error: "Email, password, and shop name are required", code: "INVALID_SIGNUP_INPUT" },
        { status: 400 },
      );
    }

    if (password.length < 6) {
      return Response.json(
        { error: "Password must be at least 6 characters long", code: "INVALID_PASSWORD" },
        { status: 400 },
      );
    }

    // 1. Local Persistence Mode
    if (persistenceMode() === "local") {
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, "local-demo-token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });

      return Response.json(
        {
          message: "Signed up in local development mode",
          user: { id: "local-dev-user", email },
          shop: { name: shopName },
        },
        { status: 201 },
      );
    }

    // 2. Supabase Production Mode
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return Response.json(
        { error: "Supabase authentication is not configured", code: "AUTH_NOT_CONFIGURED" },
        { status: 503 },
      );
    }

    const supabase = createClient(url, anonKey, { auth: { persistSession: false } });
    const { data: authData, error: authError } = await supabase.auth.signUp({
      email,
      password,
    });

    if (authError || !authData.user) {
      return Response.json(
        { error: authError?.message || "Failed to create account", code: "SIGNUP_FAILED" },
        { status: 400 },
      );
    }

    // Provision new tenant shop record for this user using service client
    const serviceClient = getServiceClient();
    const { data: newShop, error: shopError } = await serviceClient
      .from("shops")
      .insert({
        owner_id: authData.user.id,
        name: shopName,
      })
      .select("id, name")
      .single();

    if (shopError) {
      return Response.json(
        { error: "Account created but failed to provision store: " + shopError.message, code: "SHOP_PROVISION_FAILED" },
        { status: 500 },
      );
    }

    // Also provision default store_settings for the new shop
    await serviceClient.from("store_settings").insert({
      shop_id: newShop.id,
      store_name: shopName,
    });

    if (authData.session) {
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, authData.session.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: authData.session.expires_in,
      });
    }

    return Response.json(
      {
        user: { id: authData.user.id, email: authData.user.email },
        shop: newShop,
        token: authData.session?.access_token,
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
