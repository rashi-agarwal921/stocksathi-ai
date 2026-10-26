import { describe, expect, it } from "vitest";
import { answerAssistantQuestion } from "@/lib/ai/assistant";

describe("AI Assistant behavior and safety", () => {
  it("provides deterministic factual answer without API key", async () => {
    delete process.env.OPENAI_API_KEY;
    const result = await answerAssistantQuestion("Which products are low on stock?");
    expect(result.configured).toBe(false);
    expect(result.usedModel).toBe(false);
    expect(result.answer).toContain("stock");
    expect(result.setup).toContain("AI provider key is not configured");
  });

  it("handles model provider network error gracefully by falling back cleanly to store facts", async () => {
    process.env.OPENAI_API_KEY = "test-fake-key";
    process.env.OPENAI_BASE_URL = "http://localhost:9999/non-existent";

    const result = await answerAssistantQuestion("Which products are low on stock?");
    expect(result.configured).toBe(true);
    expect(result.usedModel).toBe(false);
    expect(result.answer).toContain("stock");
    expect(result.answer).not.toContain("status");

    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_BASE_URL;
  });

  it("handles 429 quota exceeded error without showing raw errors or breaking answers", async () => {
    const originalFetch = global.fetch;
    process.env.OPENAI_API_KEY = "sk-test-exhausted-quota";

    global.fetch = async () => {
      return {
        ok: false,
        status: 429,
        statusText: "Too Many Requests",
      } as unknown as Response;
    };

    try {
      const result = await answerAssistantQuestion("Which products are low on stock?");
      expect(result.configured).toBe(true);
      expect(result.usedModel).toBe(false);
      expect(result.answer).toContain("stock");
      expect(result.answer).not.toContain("429");
      expect(result.answer).not.toContain("status");
    } finally {
      global.fetch = originalFetch;
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("returns prompt guidance for empty question without hitting network", async () => {
    const result = await answerAssistantQuestion("   ");
    expect(result.answer).toContain("Ask a question");
    expect(result.usedModel).toBe(false);
  });

  it("successfully parses OpenAI chat completion payload when API key is provided", async () => {
    const originalFetch = global.fetch;
    process.env.OPENAI_API_KEY = "sk-test-valid-key";
    
    // Mock successful OpenAI response
    global.fetch = async (url, options) => {
      const opts = options as { method?: string; headers?: Record<string, string>; body?: string };
      if (typeof url === "string" && url.includes("/chat/completions")) {
        expect(opts.headers?.Authorization).toBe("Bearer sk-test-valid-key");
        const body = JSON.parse(opts.body || "{}");
        expect(body.model).toBe("gpt-4o-mini");
        expect(body.messages.length).toBe(2);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            choices: [
              {
                message: {
                  content: "Current low stock alert: Basmati Rice is below minimum threshold.",
                },
              },
            ],
          }),
        } as unknown as Response;
      }
      return originalFetch(url, options);
    };

    try {
      const result = await answerAssistantQuestion("Which products are low on stock?");
      expect(result.configured).toBe(true);
      expect(result.usedModel).toBe(true);
      expect(result.answer).toBe("Current low stock alert: Basmati Rice is below minimum threshold.");
    } finally {
      global.fetch = originalFetch;
      delete process.env.OPENAI_API_KEY;
    }
  });

  it("successfully parses Google Gemini free-tier API response when GEMINI_API_KEY is provided", async () => {
    const originalFetch = global.fetch;
    process.env.GEMINI_API_KEY = "test-gemini-free-key";

    global.fetch = async (url, options) => {
      const urlStr = String(url);
      if (urlStr.includes("generativelanguage.googleapis.com")) {
        expect(urlStr).toContain("models/gemini-1.5-flash:generateContent");
        expect(urlStr).toContain("key=test-gemini-free-key");
        const opts = options as { body?: string };
        const body = JSON.parse(opts.body || "{}");
        expect(body.systemInstruction?.parts?.[0]?.text).toContain("StockSathi AI");
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [{ text: "Gemini Free-Tier: Rice is currently below threshold." }],
                },
              },
            ],
          }),
        } as unknown as Response;
      }
      return originalFetch(url, options);
    };

    try {
      const result = await answerAssistantQuestion("Which products are low on stock?");
      expect(result.configured).toBe(true);
      expect(result.usedModel).toBe(true);
      expect(result.answer).toBe("Gemini Free-Tier: Rice is currently below threshold.");
    } finally {
      global.fetch = originalFetch;
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("handles Gemini free quota exhaustion (429) cleanly with ₹0 grounded store data", async () => {
    const originalFetch = global.fetch;
    process.env.GEMINI_API_KEY = "test-gemini-free-key";

    global.fetch = async (url) => {
      if (String(url).includes("generativelanguage.googleapis.com")) {
        return {
          ok: false,
          status: 429,
          statusText: "RESOURCE_EXHAUSTED",
        } as unknown as Response;
      }
      return originalFetch(url);
    };

    try {
      const result = await answerAssistantQuestion("Which products are low on stock?");
      expect(result.configured).toBe(true);
      expect(result.usedModel).toBe(false);
      expect(result.answer).toContain("stock");
      expect(result.answer).not.toContain("429");
      expect(result.answer).not.toContain("RESOURCE_EXHAUSTED");
    } finally {
      global.fetch = originalFetch;
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("reports safe AI provider diagnostics without leaking secret keys", async () => {
    const { getAiProviderStatus } = await import("@/lib/ai/assistant");
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENAI_API_KEY;

    // Unconfigured state
    const unconfigured = getAiProviderStatus();
    expect(unconfigured.configured).toBe(false);
    expect(unconfigured.activeProvider).toBe("database_facts");
    expect(unconfigured.geminiConfigured).toBe(false);

    // Gemini configured state
    process.env.GEMINI_API_KEY = "test-secret-value-12345";
    const withGemini = getAiProviderStatus();
    expect(withGemini.configured).toBe(true);
    expect(withGemini.activeProvider).toBe("gemini");
    expect(withGemini.geminiConfigured).toBe(true);
    expect(withGemini.geminiModel).toBe("gemini-1.5-flash");
    expect(withGemini.isFreeTierEligible).toBe(true);
    // Never expose the key string
    expect(JSON.stringify(withGemini)).not.toContain("test-secret-value-12345");

    delete process.env.GEMINI_API_KEY;
  });
});
