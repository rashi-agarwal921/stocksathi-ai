import { jsonError, readJson } from "@/lib/http";
import { archiveProduct, getState, updateProduct } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    const body = await readJson(request);
    await updateProduct(id, body, session.supabaseClient);
    return Response.json({ products: (await getState(session.supabaseClient)).products });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request);
    const { id } = await context.params;
    await archiveProduct(id, session.supabaseClient);
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
