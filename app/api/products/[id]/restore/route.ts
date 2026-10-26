import { jsonError } from "@/lib/http";
import { restoreProduct } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    await restoreProduct(id, session.supabaseClient);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
