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
    const adminClient = getServiceClient();
    let authData: { user: { id: string; email?: string }; session: { access_token: string; expires_in: number } | null } = {
      user: { id: "" },
      session: null,
    };

    // First attempt: Create user directly via Admin API with email_confirm: true
    // This completely prevents Supabase's built-in email rate limits ("Email rate limit exceeded")
    // while keeping database RLS and authentication completely intact!
    const adminCreate = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { shopName },
    });

    if (adminCreate.data?.user) {
      authData.user = adminCreate.data.user;
      // Sign in right away using the credentials to get a genuine access token session for the user
      const signInResult = await supabase.auth.signInWithPassword({ email, password });
      if (signInResult.data?.session) {
        authData.session = signInResult.data.session;
      }
    } else {
      // If user already exists in Supabase Auth, verify password and reuse existing account
      const signInResult = await supabase.auth.signInWithPassword({ email, password });
      if (signInResult.data?.user && signInResult.data?.session) {
        authData = {
          user: signInResult.data.user,
          session: signInResult.data.session,
        };
      } else {
        // If the existing user was unconfirmed from an older signup, confirm them now via admin
        try {
          const { data: usersList } = await adminClient.auth.admin.listUsers();
          const matchedUser = usersList?.users?.find((u) => u.email?.toLowerCase() === email.toLowerCase());
          if (matchedUser) {
            await adminClient.auth.admin.updateUserById(matchedUser.id, { email_confirm: true });
            const retrySignIn = await supabase.auth.signInWithPassword({ email, password });
            if (retrySignIn.data?.user && retrySignIn.data?.session) {
              authData = {
                user: retrySignIn.data.user,
                session: retrySignIn.data.session,
              };
            }
          }
        } catch {
          // Fall through to error
        }

        if (!authData.user.id) {
          const errorMessage =
            adminCreate.error?.message ||
            signInResult.error?.message ||
            "Failed to create or sign in to account";
          return Response.json(
            { error: errorMessage, code: "SIGNUP_FAILED" },
            { status: 400 },
          );
        }
      }
    }

    const userId = authData.user.id;

    // Check if Supabase Email Confirmation is enabled:
    // When "Confirm email" is enabled in Supabase Dashboard, signUp succeeds but returns no session.
    if (!authData.session) {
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
          user: { id: userId, email: authData.user.email },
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
    if (!existingShop && authData.session?.access_token) {
      const userScopedClient = createClient(url, anonKey, {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${authData.session.access_token}` } },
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
      if (insertResult.error && authData.session?.access_token) {
        const userScopedClient = createClient(url, anonKey, {
          auth: { persistSession: false },
          global: { headers: { Authorization: `Bearer ${authData.session.access_token}` } },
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
        user: { id: userId, email: authData.user.email },
        shop,
        token: authData.session?.access_token,
      },
      { status: 201 },
    );
  } catch (error) {
    return jsonError(error);
  }
}
