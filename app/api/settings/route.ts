import { jsonError, readJson } from "@/lib/http";
import { getState, persistenceMode, saveSettings } from "@/lib/store/repository";
import { isAiConfigured } from "@/lib/ai/assistant";
import { requireAuth } from "@/lib/auth/session";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request);
    const state = await getState(session.supabaseClient);
    return Response.json({
      settings: state.settings,
      persistence: persistenceMode(),
      aiConfigured: isAiConfigured(),
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function PUT(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    await saveSettings(
      {
        shopId: session.shop.id,
        storeName: String(body.storeName ?? "").trim() || "StockSathi Store",
        address: String(body.address ?? "").trim(),
        phone: String(body.phone ?? "").trim(),
        gstin: String(body.gstin ?? "").trim(),
      },
      session.supabaseClient,
    );
    return Response.json({ settings: (await getState(session.supabaseClient)).settings });
  } catch (error) {
    return jsonError(error);
  }
}
