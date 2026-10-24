import { cookies } from "next/headers";
import { AUTH_COOKIE_NAME, resolveSession } from "@/lib/auth/session";

export async function GET(request: Request) {
  const session = await resolveSession(request);
  if (!session) {
    return Response.json({ authenticated: false });
  }

  return Response.json({
    authenticated: true,
    user: session.user,
    shop: session.shop,
  });
}

export async function POST() {
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
  return Response.json({ ok: true });
}
