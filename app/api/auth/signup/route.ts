import { cookies } from "next/headers";
import { jsonError, readJson } from "@/lib/http";
import { AUTH_COOKIE_NAME } from "@/lib/auth/session";
import { persistenceMode } from "@/lib/store/repository";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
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
    const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !anonKey) {
      return Response.json(
        { error: "Supabase authentication is not configured", code: "AUTH_NOT_CONFIGURED" },
        { status: 503 },
      );
    }

    const supabase = createClient(url, anonKey, { auth: { persistSession: false } });
    
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined);
    // Register user through genuine Supabase Auth signUp
    const signUpResult = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { shopName },
        emailRedirectTo: siteUrl ? `${siteUrl}/auth/callback` : undefined,
      },
    });

    if (signUpResult.error) {
      const msg = signUpResult.error.message;
      const isRateLimit =
        signUpResult.error.status === 429 ||
        msg.toLowerCase().includes("rate limit") ||
        msg.toLowerCase().includes("too many requests") ||
        msg.toLowerCase().includes("security purposes");

      return Response.json(
        {
          error: isRateLimit
            ? "Email rate limit exceeded. Supabase limits confirmation emails on the free tier. Please wait a few minutes before trying again or request a resend later."
            : msg,
          code: isRateLimit ? "EMAIL_RATE_LIMIT" : "SIGNUP_FAILED",
          rateLimited: Boolean(isRateLimit),
        },
        { status: isRateLimit ? 429 : 400 },
      );
    }

    if (!signUpResult.data?.user) {
      return Response.json(
        { error: "Failed to create user account", code: "SIGNUP_FAILED" },
        { status: 400 },
      );
    }

    const authUser = signUpResult.data.user;
    const authSession = signUpResult.data.session;
    const userId = authUser.id;

    // Check if user already exists (identities array is empty in Supabase when user is already registered)
    // To prevent account enumeration while remaining secure:
    if (authUser.identities && authUser.identities.length === 0) {
      return Response.json(
        {
          message:
            "If an account with this email does not exist, a confirmation link has been sent. If you already have an account, please sign in.",
          requiresEmailConfirmation: true,
          email,
          user: { id: userId, email: authUser.email },
        },
        { status: 201 },
      );
    }

    // Check if Supabase Email Confirmation is enabled:
    // When "Confirm email" is enabled in Supabase Dashboard, signUp succeeds but returns no session.
    if (!authSession) {
      // Provision the shop now using privileged service client so it is immediately ready once the user confirms their email!
      const serviceClient = getServiceClient();
      const { data: existingShop } = await serviceClient
        .from("shops")
        .select("id, name")
        .eq("owner_id", userId)
        .maybeSingle();

      let shop = existingShop;
      if (!shop) {
        const { data: newShop, error: createShopErr } = await serviceClient
          .from("shops")
          .insert({
            owner_id: userId,
            name: shopName,
          })
          .select("id, name")
          .single();

        if (!createShopErr && newShop) {
          shop = newShop;
          await serviceClient.from("store_settings").insert({
            shop_id: newShop.id,
            store_name: shopName,
          });
        }
      }

      return Response.json(
        {
          message: "Account registered successfully! Please check your email to confirm your account before signing in.",
          requiresEmailConfirmation: true,
          email,
          user: { id: userId, email: authUser.email },
          shop,
        },
        { status: 201 },
      );
    }

    // Check if the user already has a shop created (idempotent retry)
    let clientToUse: SupabaseClient = getServiceClient();
    let { data: existingShop } = await clientToUse
      .from("shops")
      .select("id, name")
      .eq("owner_id", userId)
      .maybeSingle();

    // If service client encountered permission error, attempt with user client if session exists
    if (!existingShop && authSession?.access_token) {
      const userScopedClient = createClient(url, anonKey, {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${authSession.access_token}` } },
      });
      const checkWithUser = await userScopedClient
        .from("shops")
        .select("id, name")
        .eq("owner_id", userId)
        .maybeSingle();
      if (checkWithUser.data) {
        existingShop = checkWithUser.data;
        clientToUse = userScopedClient;
      }
    }

    let shop = existingShop;

    if (!shop) {
      // Provision shop record for this user
      let insertResult = await clientToUse
        .from("shops")
        .insert({
          owner_id: userId,
          name: shopName,
        })
        .select("id, name")
        .single();

      // If service role failed with permission denied and user has an active session, fallback to user-scoped client
      // (Row Level Security on shops permits owner_id = auth.uid())
      if (insertResult.error && authSession?.access_token) {
        const userScopedClient = createClient(url, anonKey, {
          auth: { persistSession: false },
          global: { headers: { Authorization: `Bearer ${authSession.access_token}` } },
        });
        insertResult = await userScopedClient
          .from("shops")
          .insert({
            owner_id: userId,
            name: shopName,
          })
          .select("id, name")
          .single();
        if (!insertResult.error) {
          clientToUse = userScopedClient;
        }
      }

      if (insertResult.error || !insertResult.data) {
        return Response.json(
          {
            error:
              "Account created but failed to provision store: " +
              (insertResult.error?.message || "Unknown error") +
              ". Please ensure Migration 0003 is applied in your Supabase SQL Editor.",
            code: "SHOP_PROVISION_FAILED",
          },
          { status: 500 },
        );
      }

      shop = insertResult.data;

      // Provision default store_settings for the new shop
      await clientToUse.from("store_settings").insert({
        shop_id: shop.id,
        store_name: shopName,
      });
    }

    if (authSession) {
      const cookieStore = await cookies();
      cookieStore.set(AUTH_COOKIE_NAME, authSession.access_token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: authSession.expires_in,
      });
    }

    return Response.json(
      {
        user: { id: userId, email: authUser.email },
        shop,
        token: authSession?.access_token,
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
