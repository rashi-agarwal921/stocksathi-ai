"use client";

import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label } from "@/components/ui/field";
import { api } from "@/lib/client";
import { useEffect, useState, type FormEvent } from "react";

export default function SettingsPage() {
  const [storeName, setStoreName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [gstin, setGstin] = useState("");
  const [persistence, setPersistence] = useState("");
  const [aiConfigured, setAiConfigured] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    api<{
      settings: { storeName: string; address: string; phone: string; gstin: string };
      persistence: string;
      aiConfigured: boolean;
    }>("/api/settings")
      .then((data) => {
        setStoreName(data.settings.storeName);
        setAddress(data.settings.address);
        setPhone(data.settings.phone);
        setGstin(data.settings.gstin);
        setPersistence(data.persistence);
        setAiConfigured(data.aiConfigured);
      })
      .catch((err: Error) => setError(err.message));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    try {
      await api("/api/settings", {
        method: "PUT",
        body: JSON.stringify({ storeName, address, phone, gstin }),
      });
      setMessage("Store profile saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    }
  }

  async function resetDemo() {
    const confirmation = window.prompt(
      'CAUTION: Resetting demo data will overwrite local products and delete all historical sales, returns, and inventory movements.\n\nTo confirm, type "RESET DEMO":'
    );
    if (confirmation !== "RESET DEMO") {
      setMessage("Demo data reset was cancelled. No data was changed.");
      return;
    }
    try {
      await api("/api/dev/reset", { method: "POST" });
      setMessage("Local demo data was reset.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Settings</h1>
        <p className="text-sm text-emerald-800/70">Receipt details and environment status. Secrets are never shown here.</p>
      </div>
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-4 md:grid-cols-2">
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">Data store</p>
          <div className="mt-2 flex items-center gap-2">
            <Badge tone={persistence === "supabase" ? "success" : "warning"}>
              {persistence === "supabase" ? "Supabase PostgreSQL" : "Local development file"}
            </Badge>
          </div>
          <p className="mt-3 text-sm text-emerald-800/70">
            {persistence === "supabase"
              ? "Sales finalize through the database RPC with row locks."
              : "Using .data/stocksathi.json. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY to persist remotely."}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">AI provider</p>
          <div className="mt-2">
            <Badge tone={aiConfigured ? "success" : "warning"}>{aiConfigured ? "Server key configured" : "No API key"}</Badge>
          </div>
          <p className="mt-3 text-sm text-emerald-800/70">
            The assistant still answers from verified store data without a key. Add OPENAI_API_KEY on the server for model-written replies.
          </p>
        </Card>
      </div>
      <Card className="p-4">
        <form className="grid gap-3 md:grid-cols-2" onSubmit={save}>
          <div className="md:col-span-2">
            <Label htmlFor="storeName">Store name</Label>
            <Input id="storeName" value={storeName} onChange={(event) => setStoreName(event.target.value)} />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="address">Address</Label>
            <Input id="address" value={address} onChange={(event) => setAddress(event.target.value)} />
          </div>
          <div>
            <Label htmlFor="phone">Phone</Label>
            <Input id="phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
          </div>
          <div>
            <Label htmlFor="gstin">GSTIN</Label>
            <Input id="gstin" value={gstin} onChange={(event) => setGstin(event.target.value)} />
          </div>
          <div>
            <Button type="submit">Save profile</Button>
          </div>
        </form>
      </Card>
      {persistence === "local" ? (
        <Card className="p-4">
          <h2 className="font-medium">Local demo data</h2>
          <p className="mt-2 text-sm text-emerald-800/70">This resets the local JSON store to the seeded DEMO- products. It is disabled when Supabase is configured.</p>
          <Button type="button" className="mt-3" variant="secondary" onClick={resetDemo}>
            Reset demo data
          </Button>
        </Card>
      ) : null}
    </div>
  );
}
