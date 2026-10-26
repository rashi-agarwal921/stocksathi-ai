"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/field";
import { api } from "@/lib/client";
import { useState } from "react";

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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">AI grocery assistant</h1>
        <p className="text-sm text-emerald-800/70">
          Answers are grounded in stored stock and sales. The assistant cannot change inventory, finalize bills, or activate offers.
        </p>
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
          {provider ? (
            <span className="text-xs text-emerald-800/80 bg-emerald-50 px-2.5 py-1 rounded-full border border-emerald-200">
              Provider: {provider === "gemini" ? "Google Gemini (Free-Tier)" : provider === "openai" ? "OpenAI" : "Verified Store Facts (Fallback)"}
              {usedModel ? " • Live Model" : " • Grounded Facts"}
            </span>
          ) : null}
        </div>
        {error ? <p className="text-sm text-red-700">{error}</p> : null}
        {answer ? <pre className="whitespace-pre-wrap rounded-xl bg-emerald-50 p-4 text-sm">{answer}</pre> : null}
      </Card>
    </div>
  );
}
