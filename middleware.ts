import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export const AUTH_COOKIE_NAME = "stocksathi_auth_token";

// Paths that do not require authentication
const PUBLIC_PATHS = [
  "/login",
  "/signup",
  "/auth/callback",
  "/auth/confirm",
  "/api/auth/login",
  "/api/auth/signup",
  "/api/auth/session",
  "/api/auth/resend-confirmation",
  "/api/status",
];

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // 1. Allow static assets, images, favicon, and next internals
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon.ico") ||
    pathname.includes(".")
  ) {
    return NextResponse.next();
  }

  // 2. Allow public auth and healthcheck routes
  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }

  // 3. Check for auth session cookie or Authorization Bearer header
  const authHeader = request.headers.get("authorization") || request.headers.get("Authorization");
  const bearerToken =
    authHeader && authHeader.toLowerCase().startsWith("bearer ")
      ? authHeader.slice(7).trim()
      : null;
  const token = request.cookies.get(AUTH_COOKIE_NAME)?.value || bearerToken;

  const isGuestUI = request.cookies.get("stocksathi_guest_mode")?.value === "1";

  if (!token) {
    // If it's an API route, return 401 JSON strictly. Guests never call protected server APIs.
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Authentication required to access this resource", code: "UNAUTHENTICATED" },
        { status: 401 },
      );
    }

    // For UI pages: allow guest demo visitors to view UI pages in read/in-memory demo mode
    if (isGuestUI) {
      return NextResponse.next();
    }

    // For unauthenticated visitors without guest session, redirect to /login
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     */
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};
