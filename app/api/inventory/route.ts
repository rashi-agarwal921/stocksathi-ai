import { jsonError, readJson } from "@/lib/http";
import { adjustStock, getState } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const state = await getState(session.supabaseClient);
    return Response.json({
      products: state.products,
      movements: state.movements,
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    await adjustStock(body.productId, body.type, Number(body.quantity), String(body.reason ?? ""), session.supabaseClient);
    const state = await getState(session.supabaseClient);
    return Response.json({ products: state.products, movements: state.movements });
  } catch (error) {
    return jsonError(error);
  }
}
