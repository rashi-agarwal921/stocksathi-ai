import { jsonError } from "@/lib/http";
import { persistenceMode, resetDemoData } from "@/lib/store/repository";
import { DomainError } from "@/lib/domain/types";

export async function POST() {
  try {
    if (persistenceMode() !== "local") {
      throw new DomainError("FORBIDDEN", "Reset is strictly disabled outside local development mode");
    }
    const state = await resetDemoData();
    return Response.json({ ok: true, products: state.products.length });
  } catch (error) {
    return jsonError(error);
  }
}
