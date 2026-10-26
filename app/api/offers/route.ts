import { jsonError, readJson } from "@/lib/http";
import { getState, upsertOffer } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const state = await getState(session.supabaseClient);
    return Response.json({ offers: state.offers, products: state.products });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    await upsertOffer(null, body, session.supabaseClient, session.shop.id);
    return Response.json({ offers: (await getState(session.supabaseClient)).offers }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
