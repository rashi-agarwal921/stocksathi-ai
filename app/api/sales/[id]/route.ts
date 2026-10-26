import { jsonError } from "@/lib/http";
import { getSaleDetail } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    return Response.json(await getSaleDetail(id, session.supabaseClient));
  } catch (error) {
    return jsonError(error);
  }
}
