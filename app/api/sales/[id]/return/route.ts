import { jsonError, readJson } from "@/lib/http";
import { returnItems } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const body = await readJson(request);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const quantities = Array.isArray(body.quantities) ? body.quantities : [];
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined;
    await returnItems(id, quantities, reason, idempotencyKey, session.supabaseClient);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
