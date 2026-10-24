import { jsonError, readJson } from "@/lib/http";
import { getState, upsertOffer } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    await requireAuth(request);
    const state = await getState();
    return Response.json({ offers: state.offers, products: state.products });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await requireAuth(request);
    const body = await readJson(request);
    await upsertOffer(null, body);
    return Response.json({ offers: (await getState()).offers }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
