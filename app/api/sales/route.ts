import { jsonError, readJson } from "@/lib/http";
import { completeSale, getSalesSummary } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const { searchParams } = new URL(request.url);
    const summary = await getSalesSummary(
      searchParams.get("from") ?? undefined,
      searchParams.get("to") ?? undefined,
      session.supabaseClient,
    );
    return Response.json(summary);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    const idempotencyKey = String(body.idempotencyKey ?? "").trim();
    if (!idempotencyKey) {
      return Response.json({ error: "idempotencyKey is required", code: "INVALID_SALE" }, { status: 400 });
    }
    const result = await completeSale(
      {
        items: body.items ?? [],
        billDiscountType: body.billDiscountType ?? "none",
        billDiscountValue: Number(body.billDiscountValue ?? 0),
        offerId: body.offerId ?? null,
        idempotencyKey,
      },
      session.supabaseClient,
    );
    return Response.json(result, { status: result.replayed ? 200 : 201 });
  } catch (error) {
    return jsonError(error);
  }
}
