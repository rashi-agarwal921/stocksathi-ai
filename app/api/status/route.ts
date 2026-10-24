import { isAiConfigured } from "@/lib/ai/assistant";
import { persistenceMode } from "@/lib/store/repository";

export async function GET() {
  return Response.json({
    persistence: persistenceMode(),
    aiConfigured: isAiConfigured(),
  });
}
