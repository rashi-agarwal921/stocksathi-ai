import { answerAssistantQuestion } from "@/lib/ai/assistant";
import { jsonError, readJson } from "@/lib/http";
import { requireAuth } from "@/lib/auth/session";

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const body = await readJson(request);
    return Response.json(await answerAssistantQuestion(String(body.question ?? ""), session.supabaseClient));
  } catch (error) {
    return jsonError(error);
  }
}
