"use client";

import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { api } from "@/lib/client";
import { isOfferActive } from "@/lib/domain/offers";
import type { Offer, Product } from "@/lib/domain/types";
import { formatINR } from "@/lib/utils";
import { useEffect, useState, type FormEvent } from "react";

const empty = {
  name: "",
  type: "percentage",
  percentOff: "10",
  amountOff: "20",
  buyQty: "2",
  getQty: "1",
  appliesToProductId: "",
  minPurchase: "",
  startsAt: new Date().toISOString().slice(0, 16),
  endsAt: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 16),
  active: true,
  stackable: false,
};

export default function OffersPage() {
  const [offers, setOffers] = useState<Offer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [form, setForm] = useState(empty);
  const [editing, setEditing] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const data = await api<{ offers: Offer[]; products: Product[] }>("/api/offers");
    setOffers(data.offers);
    setProducts(data.products);
  }

  useEffect(() => {
    let active = true;
    api<{ offers: Offer[]; products: Product[] }>("/api/offers")
      .then((data) => {
        if (!active) return;
        setOffers(data.offers);
        setProducts(data.products);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    const payload = {
      ...form,
      percentOff: Number(form.percentOff),
      amountOff: Number(form.amountOff),
      buyQty: Number(form.buyQty),
      getQty: Number(form.getQty),
      minPurchase: form.minPurchase ? Number(form.minPurchase) : null,
      appliesToProductId: form.appliesToProductId || null,
      startsAt: new Date(form.startsAt).toISOString(),
      endsAt: new Date(form.endsAt).toISOString(),
    };
    try {
      if (editing) await api(`/api/offers/${editing}`, { method: "PATCH", body: JSON.stringify(payload) });
      else await api("/api/offers", { method: "POST", body: JSON.stringify(payload) });
      setMessage(editing ? "Offer updated. It is not applied until selected and validated at checkout." : "Offer saved. It will not apply until a cashier selects it on a valid cart.");
      setEditing(null);
      setForm(empty);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Offers and discounts</h1>
        <p className="text-sm text-emerald-800/70">Offers never auto-apply from AI. Eligibility is always checked on the server.</p>
      </div>
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
        <Card className="overflow-auto p-4">
          <table className="w-full text-sm">
            <thead className="text-left text-emerald-800/70">
              <tr>
                <th className="py-2">Offer</th>
                <th>Rule</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {offers.map((offer) => (
                <tr key={offer.id} className="border-t border-emerald-50">
                  <td className="py-2">
                    <div className="font-medium">{offer.name}</div>
                    <div className="text-xs text-emerald-800/60">
                      {new Date(offer.startsAt).toLocaleDateString("en-IN")} – {new Date(offer.endsAt).toLocaleDateString("en-IN")}
                    </div>
                  </td>
                  <td>
                    {offer.type === "percentage" && `${offer.percentOff}% off`}
                    {offer.type === "fixed" && `${formatINR(offer.amountOff ?? 0)} off`}
                    {offer.type === "buy_x_get_y" && `Buy ${offer.buyQty} get ${offer.getQty} free`}
                  </td>
                  <td>
                    <Badge tone={offer.active && isOfferActive(offer) ? "success" : "neutral"}>
                      {offer.active && isOfferActive(offer) ? "Active" : "Inactive"}
                    </Badge>
                  </td>
                  <td>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => {
                        setEditing(offer.id);
                        setForm({
                          name: offer.name,
                          type: offer.type,
                          percentOff: String(offer.percentOff ?? 10),
                          amountOff: String(offer.amountOff ?? 20),
                          buyQty: String(offer.buyQty ?? 2),
                          getQty: String(offer.getQty ?? 1),
                          appliesToProductId: offer.appliesToProductId ?? "",
                          minPurchase: offer.minPurchase ? String(offer.minPurchase) : "",
                          startsAt: offer.startsAt.slice(0, 16),
                          endsAt: offer.endsAt.slice(0, 16),
                          active: offer.active,
                          stackable: offer.stackable,
                        });
                      }}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <Card className="p-4">
          <h2 className="mb-4 font-medium">{editing ? "Edit offer" : "Create offer"}</h2>
          <form className="space-y-3" onSubmit={save}>
            <div>
              <Label htmlFor="name">Name</Label>
              <Input id="name" required value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} />
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <Select id="type" value={form.type} onChange={(event) => setForm({ ...form, type: event.target.value })}>
                <option value="percentage">Percentage</option>
                <option value="fixed">Fixed amount</option>
                <option value="buy_x_get_y">Buy X Get Y</option>
              </Select>
            </div>
            {form.type === "percentage" ? (
              <div>
                <Label htmlFor="percent">Percent off</Label>
                <Input id="percent" type="number" min={0} max={100} value={form.percentOff} onChange={(event) => setForm({ ...form, percentOff: event.target.value })} />
              </div>
            ) : null}
            {form.type === "fixed" ? (
              <div>
                <Label htmlFor="amount">Amount off</Label>
                <Input id="amount" type="number" min={0} value={form.amountOff} onChange={(event) => setForm({ ...form, amountOff: event.target.value })} />
              </div>
            ) : null}
            {form.type === "buy_x_get_y" ? (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="buy">Buy qty</Label>
                  <Input id="buy" type="number" min={1} value={form.buyQty} onChange={(event) => setForm({ ...form, buyQty: event.target.value })} />
                </div>
                <div>
                  <Label htmlFor="get">Get qty free</Label>
                  <Input id="get" type="number" min={1} value={form.getQty} onChange={(event) => setForm({ ...form, getQty: event.target.value })} />
                </div>
              </div>
            ) : null}
            <div>
              <Label htmlFor="product">Applies to</Label>
              <Select id="product" value={form.appliesToProductId} onChange={(event) => setForm({ ...form, appliesToProductId: event.target.value })}>
                <option value="">Entire cart / matching items</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="min">Minimum purchase</Label>
              <Input id="min" type="number" min={0} value={form.minPurchase} onChange={(event) => setForm({ ...form, minPurchase: event.target.value })} />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="start">Starts</Label>
                <Input id="start" className="w-full text-xs" type="datetime-local" value={form.startsAt} onChange={(event) => setForm({ ...form, startsAt: event.target.value })} />
              </div>
              <div>
                <Label htmlFor="end">Ends</Label>
                <Input id="end" className="w-full text-xs" type="datetime-local" value={form.endsAt} onChange={(event) => setForm({ ...form, endsAt: event.target.value })} />
              </div>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-emerald-100 bg-emerald-50/50 p-2.5">
              <label className="flex items-center gap-2 text-sm font-medium text-emerald-950 cursor-pointer">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500"
                  checked={form.active}
                  onChange={(event) => setForm({ ...form, active: event.target.checked })}
                />
                <span>Active for POS cashier selection</span>
              </label>
              <Badge tone={form.active ? "success" : "neutral"}>
                {form.active ? "Enabled" : "Disabled"}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Button type="submit">{editing ? "Update offer" : "Create offer"}</Button>
              {editing ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setEditing(null);
                    setForm(empty);
                  }}
                >
                  Cancel
                </Button>
              ) : null}
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
