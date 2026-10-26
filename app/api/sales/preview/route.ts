import { jsonError, readJson } from "@/lib/http";
import { previewBill } from "@/lib/store/repository";
import { requireAuth } from "@/lib/auth/session";

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    const bill = await previewBill(
      {
        items: body.items ?? [],
        billDiscountType: body.billDiscountType ?? "none",
        billDiscountValue: Number(body.billDiscountValue ?? 0),
        offerId: body.offerId ?? null,
      },
      session.supabaseClient,
    );
    return Response.json(bill);
  } catch (error) {
    return jsonError(error);
  }
}
