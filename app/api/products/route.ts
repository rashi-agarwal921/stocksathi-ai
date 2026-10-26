import { jsonError, readJson } from "@/lib/http";
import { createProduct, getState } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const { searchParams } = new URL(request.url);
    const q = (searchParams.get("q") ?? "").trim().toLowerCase();
    const category = searchParams.get("category");
    const status = searchParams.get("status") ?? "active";
    const state = await getState(session.supabaseClient);
    let products = state.products;
    if (status !== "all") products = products.filter((product) => product.status === status);
    if (category && category !== "all") products = products.filter((product) => product.category === category);
    if (q) {
      products = products.filter((product) =>
        [product.name, product.sku, product.barcode ?? "", product.category].join(" ").toLowerCase().includes(q),
      );
    }
    return Response.json({ products });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    await createProduct(body, session.supabaseClient);
    const state = await getState(session.supabaseClient);
    return Response.json({ products: state.products }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
