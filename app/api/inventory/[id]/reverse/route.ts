import { jsonError, readJson } from "@/lib/http";
import { getState, reverseMovement } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const body = await readJson(request);
    await reverseMovement(id, String(body.reason ?? ""));
    const state = await getState(session.supabaseClient);
    return Response.json({ ok: true, products: state.products, movements: state.movements });
  } catch (error) {
    return jsonError(error);
  }
}
