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

  it("handles model provider network error gracefully by falling back to store facts", async () => {
    process.env.OPENAI_API_KEY = "test-fake-key";
    process.env.OPENAI_BASE_URL = "http://localhost:9999/non-existent";

    const result = await answerAssistantQuestion("Which products are low on stock?");
    expect(result.configured).toBe(true);
    expect(result.usedModel).toBe(false);
    expect(result.answer).toContain("verified store data");

    delete process.env.OPENAI_API_KEY;
    delete process.env.OPENAI_BASE_URL;
  });

  it("returns prompt guidance for empty question without hitting network", async () => {
    const result = await answerAssistantQuestion("   ");
    expect(result.answer).toContain("Ask a question");
    expect(result.usedModel).toBe(false);
  });
});
