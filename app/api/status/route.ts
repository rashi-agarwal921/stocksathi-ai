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

  let geminiDiagnostic: { status?: number; error?: string; modelAttempted?: string } | null = null;
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    try {
      const probeModel = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 9000);
      const probeRes = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${probeModel}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ role: "user", parts: [{ text: "Hello" }] }],
          }),
        }
      );
      clearTimeout(timeoutId);
      if (probeRes.ok) {
        const payload = await probeRes.json();
        const text = payload.candidates?.[0]?.content?.parts?.[0]?.text;
        geminiDiagnostic = {
          status: probeRes.status,
          modelAttempted: probeModel,
          success: Boolean(text),
        };
      } else {
        let snippet = "";
        try {
          const probeJson = await probeRes.json();
          snippet = probeJson?.error?.message ?? "";
        } catch {
          // ignore
        }
        geminiDiagnostic = {
          status: probeRes.status,
          error: snippet || probeRes.statusText,
          modelAttempted: probeModel,
        };
      }
    } catch (probeErr) {
      geminiDiagnostic = {
        error: probeErr instanceof Error ? probeErr.message : "network error",
      };
    }
  }

  return Response.json({
    persistence,
    aiConfigured: isAiConfigured(),
    aiProvider: getAiProviderStatus(),
    geminiDiagnostic,
  });
}
