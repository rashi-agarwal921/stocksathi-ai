import { getAiProviderStatus, isAiConfigured } from "@/lib/ai/assistant";
import { persistenceMode } from "@/lib/store/repository";

export async function GET(request: Request) {
  void request.url;
  let persistence: "supabase" | "local" | "unconfigured" = "local";
  try {
    persistence = persistenceMode();
  } catch {
    persistence = "unconfigured";
  }

  return Response.json({
    persistence,
    aiConfigured: isAiConfigured(),
    aiProvider: getAiProviderStatus(),
  });
}
