import { cookies } from "next/headers";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { isSupabaseConfigured } from "../supabase/server";
import { DomainError } from "../domain/types";
import { LOCAL_DEMO_SHOP_ID } from "../store/seed";
import { persistenceMode } from "../store/repository";

export const AUTH_COOKIE_NAME = "stocksathi_auth_token";

export type SessionContext = {
  user: {
    id: string;
    email?: string;
  };
  shop: {
    id: string;
    name: string;
    isDemo?: boolean;
  };
  supabaseClient?: SupabaseClient;
};

/**
 * Creates a scoped Supabase client authenticated on behalf of a specific user token.
 * This client respects Row-Level Security (RLS) and sets auth.uid() inside database calls.
 */
export function createUserClient(accessToken: string): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new DomainError("SUPABASE_NOT_CONFIGURED", "Supabase client credentials are missing");
  }

  return createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Extracts the bearer token from the Authorization header or the session cookie.
 */
export async function extractAuthToken(request?: Request): Promise<string | null> {
  if (request) {
    const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      const token = authHeader.slice(7).trim();
      if (token) return token;
    }
  }

  try {
    const cookieStore = await cookies();
    const cookie = cookieStore.get(AUTH_COOKIE_NAME);
    if (cookie?.value) {
      return cookie.value.trim();
    }
  } catch {
    // cookies() may throw outside Next.js request context (e.g. in standalone tests)
  }

  return null;
}

/**
 * Verifies session credentials and resolves the caller's shop context.
 * In local persistence mode, returns the stable local demo shop context.
 * In Supabase mode, verifies the JWT against Supabase Auth, fetches the user's registered shop,
 * and returns the authenticated context along with a user-scoped Supabase client.
 */
export async function resolveSession(request?: Request): Promise<SessionContext | null> {
  const mode = persistenceMode();

  // 1. Local Development Mode (Offline JSON)
  if (mode === "local") {
    // In local development, return the local demo session context
    return {
      user: {
        id: "local-dev-user",
        email: "demo@stocksathi.local",
      },
      shop: {
        id: LOCAL_DEMO_SHOP_ID,
        name: "StockSathi Local Store",
        isDemo: true,
      },
    };
  }

  // 2. Supabase Production Mode
  if (!isSupabaseConfigured()) {
    return null;
  }

  const token = await extractAuthToken(request);
  if (!token) {
    return null;
  }

  const userClient = createUserClient(token);
  const { data: userData, error: userError } = await userClient.auth.getUser(token);
  if (userError || !userData?.user) {
    return null;
  }

  const user = userData.user;

  // Resolve user's shop using user-scoped client
  let { data: shopData, error: shopError } = await userClient
    .from("shops")
    .select("id, name")
    .eq("owner_id", user.id)
    .maybeSingle();

  // If userClient couldn't find a shop (e.g. RLS timing or missing table record),
  // check with privileged service client or safely auto-provision one without duplicates
  if (shopError || !shopData) {
    try {
      const { getServiceClient } = await import("@/lib/supabase/server");
      const serviceClient = getServiceClient();
      const lookup = await serviceClient
        .from("shops")
        .select("id, name")
        .eq("owner_id", user.id)
        .maybeSingle();

      if (lookup.data) {
        shopData = lookup.data;
        shopError = null;
      } else {
        // Genuinely missing shop: provision default shop for this authenticated user
        const defaultName = (user.email?.split("@")[0] || "My Store") + " Store";
        const insertRes = await serviceClient
          .from("shops")
          .insert({
            owner_id: user.id,
            name: defaultName,
          })
          .select("id, name")
          .single();

        if (insertRes.data) {
          shopData = insertRes.data;
          shopError = null;
          await serviceClient.from("store_settings").insert({
            shop_id: insertRes.data.id,
            store_name: defaultName,
          });
        }
      }
    } catch {
      // Continue with whatever shopData was found
    }
  }

  if (shopError || !shopData) {
    // User is authenticated in Supabase Auth, but does not own a registered shop yet
    return {
      user: {
        id: user.id,
        email: user.email,
      },
      shop: {
        id: "",
        name: "Unassigned Shop",
      },
      supabaseClient: userClient,
    };
  }

  return {
    user: {
      id: user.id,
      email: user.email,
    },
    shop: {
      id: String(shopData.id),
      name: String(shopData.name),
      isDemo: false,
    },
    supabaseClient: userClient,
  };
}

/**
 * Enforces server-side authentication and shop context.
 * Throws 401 UNAUTHENTICATED if unauthenticated or token is invalid.
 * Throws 403 FORBIDDEN if user has no assigned shop or cannot be authorized.
 */
export async function requireAuth(request?: Request): Promise<SessionContext> {
  const session = await resolveSession(request);
  if (!session) {
    throw new DomainError("UNAUTHENTICATED", "Authentication required to access this resource");
  }

  if (!session.shop.id) {
    throw new DomainError("FORBIDDEN", "No registered shop found for this account");
  }

  return session;
}
