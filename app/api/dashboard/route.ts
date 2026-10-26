import { jsonError } from "@/lib/http";
import { getDashboard } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    return Response.json(await getDashboard(session.supabaseClient));
  } catch (error) {
    return jsonError(error);
  }
}
