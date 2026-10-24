import { jsonError, readJson } from "@/lib/http";
import { getState, upsertOffer } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAuth(request);
    const { id } = await context.params;
    const body = await readJson(request);
    await upsertOffer(id, body);
    return Response.json({ offers: (await getState()).offers });
  } catch (error) {
    return jsonError(error);
  }
}
