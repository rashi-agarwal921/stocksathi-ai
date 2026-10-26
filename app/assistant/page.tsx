"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { api } from "@/lib/client";
import { useEffect, useState } from "react";

const prompts = [
  "Which products are low in stock?",
  "Which products sold the most this week?",
  "What should I reorder?",
  "Which products have approaching expiry dates?",
  "What promotions could help slow-moving products?",
];

export default function AssistantPage() {
  const [question, setQuestion] = useState(prompts[0]);
  const [answer, setAnswer] = useState("");
  const [setup, setSetup] = useState("");
  const [usedModel, setUsedModel] = useState<boolean | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    // Load initial configured AI status so user immediately sees badge before asking
    fetch("/api/status")
      .then((res) => res.json())
      .then((data) => {
        if (data?.aiProvider) {
          setProvider(data.aiProvider.activeProvider ?? null);
          // On initial load before an actual prompt request completes, model has not yet run
          setUsedModel(false);
        }
      })
      .catch(() => {
        // Ignore status fetch failures
      });
  }, []);

  async function ask(nextQuestion = question) {
    setBusy(true);
    setError("");
    try {
      const result = await api<{ answer: string; setup?: string; usedModel?: boolean; provider?: string }>("/api/assistant", {
        method: "POST",
        body: JSON.stringify({ question: nextQuestion }),
      });
      setAnswer(result.answer);
      setSetup(result.setup ?? "");
      setUsedModel(Boolean(result.usedModel));
      setProvider(result.provider ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Assistant failed");
    } finally {
      setBusy(false);
    }
  }

  // Display "Gemini Live" ONLY when usedModel is strictly true and provider is gemini.
  // Otherwise display "Database Fallback" (₹0 verified store facts).
  const isGeminiLive = usedModel === true && (provider === "gemini" || !provider);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold">AI grocery assistant</h1>
          <p className="text-sm text-emerald-800/70">
            Answers are grounded in stored stock and sales. The assistant cannot change inventory, finalize bills, or activate offers.
          </p>
        </div>
        <div>
          {isGeminiLive ? (
            <span
              data-testid="ai-status-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300 bg-emerald-100/90 px-3 py-1 text-xs font-semibold text-emerald-900 shadow-sm"
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Gemini Live
            </span>
          ) : (
            <span
              data-testid="ai-status-badge"
              className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900 shadow-sm"
            >
              <span className="h-2 w-2 rounded-full bg-amber-500" />
              Database Fallback
            </span>
          )}
        </div>
      </div>
      {setup ? <Card className="border-amber-200 bg-amber-50 p-4 text-sm">{setup}</Card> : null}
      <div className="flex flex-wrap gap-2">
        {prompts.map((prompt) => (
          <Button
            key={prompt}
            type="button"
            variant="secondary"
            onClick={() => {
              setQuestion(prompt);
              void ask(prompt);
            }}
          >
            {prompt}
          </Button>
        ))}
      </div>
      <Card className="space-y-4 p-4">
        <Textarea value={question} onChange={(event) => setQuestion(event.target.value)} />
        <div className="flex items-center justify-between">
          <Button type="button" disabled={busy} onClick={() => ask()}>
            {busy ? "Checking store data…" : "Ask"}
          </Button>
          <div className="flex items-center gap-2">
            {isGeminiLive ? (
              <span className="text-xs text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200 font-medium">
                Google Gemini (Free-Tier) • Live Model
              </span>
            ) : (
              <span className="text-xs text-amber-800 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200 font-medium">
                Verified Store Facts • Database Fallback (₹0)
              </span>
            )}
          </div>
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {answer ? <pre className="whitespace-pre-wrap rounded-xl bg-emerald-50 p-4 text-sm">{answer}</pre> : null}
      </Card>
    </div>
  );
}
