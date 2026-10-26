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
});
