import { assistantFacts } from "../domain/summaries";
import { getState } from "../store/repository";
import type { SupabaseClient } from "@supabase/supabase-js";

export function isAiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY || process.env.OPENAI_API_KEY);
}

export function getAiProviderStatus() {
  const hasGemini = Boolean(process.env.GEMINI_API_KEY);
  const hasOpenAi = Boolean(process.env.OPENAI_API_KEY);
  return {
    configured: hasGemini || hasOpenAi,
    activeProvider: hasGemini ? "gemini" : hasOpenAi ? "openai" : "database_facts",
    geminiConfigured: hasGemini,
    geminiModel: process.env.GEMINI_MODEL ?? "gemini-3.8-flash",
    openaiConfigured: hasOpenAi,
    isFreeTierEligible: true,
  };
}

function factsToAnswer(question: string, facts: ReturnType<typeof assistantFacts>) {
  const q = question.toLowerCase();
  const lines: string[] = [];

  if (q.includes("low") || q.includes("reorder") || q.includes("replenish") || q.includes("stock")) {
    if (!facts.lowStock.length) {
      lines.push("No products are currently at or below their minimum stock level.");
    } else {
      lines.push("Low-stock products that should be replenished:");
      for (const product of facts.lowStock) {
        lines.push(`- ${product.name} (${product.sku}): ${product.stock} ${product.unit} on hand, minimum ${product.minStock}.`);
      }
    }
  }

  if (q.includes("sold") || q.includes("best") || q.includes("week")) {
    if (!facts.bestSellersThisWeek.length) {
      lines.push("There is not enough sales data this week to rank best-selling products.");
    } else {
      lines.push("Best-selling products in the last 7 days:");
      for (const item of facts.bestSellersThisWeek) {
        lines.push(`- ${item.name}: ${item.quantity} units, ₹${item.revenue.toFixed(2)} net line totals.`);
      }
    }
  }

  if (q.includes("expir")) {
    if (!facts.approachingExpiry.length) {
      lines.push("No tracked products expire within the next 7 days.");
    } else {
      lines.push("Products approaching expiry (next 7 days):");
      for (const product of facts.approachingExpiry) {
        lines.push(`- ${product.name} (${product.sku}), expiry ${product.expiryDate}, stock ${product.stock} ${product.unit}.`);
      }
    }
  }

  if (q.includes("promo") || q.includes("offer") || q.includes("slow") || q.includes("discount")) {
    if (!facts.slowMovers.length) {
      lines.push("There is not enough data to identify slow-moving products this week.");
    } else {
      lines.push("Slow-moving products with remaining stock (no units sold in the last 7 days). These are suggestions only and are not activated:");
      for (const product of facts.slowMovers) {
        lines.push(`- Consider a limited offer on ${product.name} (${product.sku}) at ₹${product.sellingPrice.toFixed(2)}, stock ${product.stock}.`);
      }
    }
  }

  if (!lines.length) {
    lines.push("I can answer from store data about low stock, weekly best sellers, expiry dates, reorder needs, and slow-moving promotion ideas.");
    if (facts.lowStock.length) {
      lines.push(`Currently ${facts.lowStock.length} product(s) are low in stock.`);
    } else {
      lines.push("No products are currently below minimum stock.");
    }
    if (!facts.bestSellersThisWeek.length) {
      lines.push("Weekly sales ranking is unavailable until at least one bill is finalized.");
    }
  }

  return lines.join("\n");
}

export async function answerAssistantQuestion(question: string, client?: SupabaseClient) {
  const trimmed = question.trim();
  if (!trimmed) {
    return {
      answer: "Ask a question about stock, sales, expiry, or promotions.",
      configured: isAiConfigured(),
      usedModel: false,
    };
  }

  const state = await getState(client);
  const facts = assistantFacts(state);
  const grounded = factsToAnswer(trimmed, facts);

  if (!isAiConfigured()) {
    return {
      answer: grounded,
      configured: false,
      usedModel: false,
      setup:
        "AI provider key is not configured. Add free-tier GEMINI_API_KEY (or OPENAI_API_KEY) on the server to enable AI model-written answers. Stock, sales, and prices above come directly and securely from your store database at ₹0 cost.",
    };
  }

  // 1. Prioritize Google Gemini (Eligible Free-Tier: gemini-3.8-flash / gemini-2.5-flash / gemini-2.0-flash)
  const geminiKey = process.env.GEMINI_API_KEY;
  if (geminiKey) {
    // Model candidates: explicit GEMINI_MODEL env var, followed by active free-tier flash variants
    const primaryModel = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";
    const modelCandidates = Array.from(
      new Set([primaryModel, "gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"])
    );

    for (const model of modelCandidates) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);

        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${geminiKey}`;
        const response = await fetch(endpoint, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: {
              parts: [
                {
                  text: "You are StockSathi AI, a read-only grocery store assistant. You must ONLY answer questions based on the verified store facts provided. Never invent or hallucinate stock levels, prices, expiry dates, or sales figures. If asked to finalize a sale, deduct inventory, or change prices, decline and explain you are read-only. Keep answers concise, clear, and helpful.",
                },
              ],
            },
            contents: [
              {
                role: "user",
                parts: [
                  {
                    text: `VERIFIED STORE FACTS (JSON):\n${JSON.stringify(facts, null, 2)}\n\nUSER QUESTION: ${trimmed}`,
                  },
                ],
              },
            ],
            generationConfig: {
              temperature: 0.1,
              maxOutputTokens: 1024,
            },
          }),
        });

        clearTimeout(timeoutId);

        if (response.ok) {
          const payload = (await response.json()) as {
            candidates?: Array<{
              content?: {
                parts?: Array<{ text?: string }>;
              };
            }>;
          };
          const text = payload.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (text) {
            console.info(`[Assistant] Successfully served response via Google Gemini (${model}) with usedModel=true`);
            return {
              answer: text,
              configured: true,
              usedModel: true,
              provider: "gemini",
            };
          }
        } else {
          // Log sanitized diagnostic details without exposing the key or sensitive information
          let errorBodySnippet = "";
          try {
            const errJson = await response.json();
            errorBodySnippet = errJson?.error?.message ? `: ${errJson.error.message}` : "";
          } catch {
            // Non-JSON body
          }
          console.warn(
            `[Assistant] Google Gemini (${model}) responded with HTTP ${response.status}${errorBodySnippet}.`
          );

          // If 404 (model not found/retired), 400 (unsupported model), or 503 (temporary high demand spike), try next candidate
          if (response.status === 404 || response.status === 400 || response.status === 503) {
            continue;
          }
          // If 429 (quota exhausted) or 403 (restricted key), break and fallback cleanly to store facts
          break;
        }
      } catch (err) {
        console.warn(
          `[Assistant] Google Gemini (${model}) request failed (${err instanceof Error ? err.message : "network error"}).`
        );
      }
    }
  }

  // 2. OpenAI fallback if configured
  if (process.env.OPENAI_API_KEY) {
    try {
      const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);

      const response = await fetch(process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1/chat/completions", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          messages: [
            {
              role: "system",
              content:
                "You are StockSathi AI, a read-only grocery store assistant. You must ONLY answer questions based on the verified facts provided. Never invent or hallucinate stock levels, prices, expiry dates, or sales figures. If asked to finalize a sale, deduct inventory, or change prices, decline and explain you are read-only.",
            },
            {
              role: "user",
              content: `VERIFIED STORE FACTS (JSON):\n${JSON.stringify(facts, null, 2)}\n\nUSER QUESTION: ${trimmed}`,
            },
          ],
        }),
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const payload = (await response.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = payload.choices?.[0]?.message?.content?.trim();
        if (text) {
          console.info(`[Assistant] Successfully served response via OpenAI (${model}) with usedModel=true`);
          return {
            answer: text,
            configured: true,
            usedModel: true,
            provider: "openai",
          };
        }
      } else {
        console.warn(`[Assistant] OpenAI (${model}) responded with status ${response.status}. Falling back to verified store facts.`);
      }
    } catch (err) {
      console.warn(`[Assistant] OpenAI request failed (${err instanceof Error ? err.message : "network error"}). Falling back to verified store facts.`);
    }
  }

  // 3. Guaranteed ₹0 Fallback using verified store data from Supabase
  console.info("[Assistant] Served response using verified store database facts (usedModel=false, ₹0 cost).");
  return {
    answer: grounded,
    configured: isAiConfigured(),
    usedModel: false,
    provider: "database_facts",
  };
}
