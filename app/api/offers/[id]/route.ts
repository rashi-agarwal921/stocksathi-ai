import { jsonError, readJson } from "@/lib/http";
import { getState, upsertOffer } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const body = await readJson(request);
    await upsertOffer(id, body, session.supabaseClient, session.shop.id);
    return Response.json({ offers: (await getState(session.supabaseClient)).offers });
  } catch (error) {
    return jsonError(error);
  }
}
