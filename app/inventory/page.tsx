"use client";

import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select, Textarea } from "@/components/ui/field";
import { api } from "@/lib/client";
import type { InventoryMovement, Product } from "@/lib/domain/types";
import { formatQty } from "@/lib/utils";
import { useEffect, useState, type FormEvent } from "react";

export default function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [movements, setMovements] = useState<InventoryMovement[]>([]);
  const [productId, setProductId] = useState("");
  const [type, setType] = useState<"purchase" | "adjustment">("purchase");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const data = await api<{ products: Product[]; movements: InventoryMovement[] }>("/api/inventory");
    setProducts(data.products);
    setMovements(data.movements);
  }

  useEffect(() => {
    let active = true;
    api<{ products: Product[]; movements: InventoryMovement[] }>("/api/inventory")
      .then((data) => {
        if (!active) return;
        setProducts(data.products);
        setMovements(data.movements);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/inventory", {
        method: "POST",
        body: JSON.stringify({ productId, type, quantity: Number(quantity), reason }),
      });
      setMessage(type === "purchase" ? "Purchase recorded." : "Adjustment recorded.");
      setQuantity("");
      setReason("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Inventory update failed");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Inventory</h1>
        <p className="text-sm text-emerald-800/70">Purchases increase stock. Adjustments require a reason and can increase or decrease stock.</p>
      </div>
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
      {error ? <p className="text-sm text-red-700">{error}</p> : null}
      <div className="grid gap-6 xl:grid-cols-[320px_1fr]">
        <Card className="p-4">
          <h2 className="mb-4 font-medium">Stock movement</h2>
          <form className="space-y-3" onSubmit={submit}>
            <div>
              <Label htmlFor="product">Product</Label>
              <Select id="product" required value={productId} onChange={(event) => setProductId(event.target.value)}>
                <option value="">Select product</option>
                {products.map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name} ({formatQty(product.currentStock, product.unit)})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="type">Type</Label>
              <Select id="type" value={type} onChange={(event) => setType(event.target.value as typeof type)}>
                <option value="purchase">Purchase</option>
                <option value="adjustment">Adjustment</option>
              </Select>
            </div>
            <div>
              <Label htmlFor="qty">Quantity</Label>
              <Input id="qty" required type="number" step="0.001" value={quantity} onChange={(event) => setQuantity(event.target.value)} />
              <p className="mt-1 text-xs text-emerald-800/70">
                Purchases always add stock. Adjustments use a signed quantity, for example -2 to reduce.
              </p>
            </div>
            <div>
              <Label htmlFor="reason">Reason</Label>
              <Textarea id="reason" required value={reason} onChange={(event) => setReason(event.target.value)} />
            </div>
            <Button type="submit">Record movement</Button>
          </form>
        </Card>
        <Card className="p-4 overflow-auto">
          <h2 className="mb-4 font-medium">Stock ledger</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-emerald-800/70">
              <tr>
                <th className="py-2">When</th>
                <th>Product</th>
                <th>Type</th>
                <th>Qty</th>
                <th>Reason</th>
                <th className="text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((entry) => {
                const product = products.find((item) => item.id === entry.productId);
                const isReversal = entry.reason.startsWith("[Reversal of");
                const isSale = entry.type === "sale";
                const isAlreadyReversed = movements.some((m) => m.reason.startsWith(`[Reversal of ${entry.id}]`));

                async function handleReverse() {
                  const reverseReason = window.prompt(
                    `Enter a reason for reversing this movement (${entry.quantityDelta > 0 ? "+" : ""}${entry.quantityDelta} ${product?.name || "product"}):`
                  );
                  if (!reverseReason || !reverseReason.trim()) return;
                  try {
                    setError("");
                    await api(`/api/inventory/${entry.id}/reverse`, {
                      method: "POST",
                      body: JSON.stringify({ reason: reverseReason.trim() }),
                    });
                    setMessage("Corrective reversal movement recorded successfully.");
                    await load();
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "Reversal failed");
                  }
                }

                return (
                  <tr key={entry.id} className="border-t border-emerald-50">
                    <td className="py-2">{new Date(entry.createdAt).toLocaleString("en-IN")}</td>
                    <td>{product?.name ?? entry.productId}</td>
                    <td>
                      <Badge tone={entry.type === "sale" ? "danger" : entry.type === "purchase" ? "success" : "neutral"}>
                        {entry.type}
                      </Badge>
                    </td>
                    <td className="font-mono">{entry.quantityDelta > 0 ? `+${entry.quantityDelta}` : entry.quantityDelta}</td>
                    <td>{entry.reason}</td>
                    <td className="text-right">
                      {!isSale && !isReversal && !isAlreadyReversed ? (
                        <Button
                          type="button"
                          variant="ghost"
                          onClick={handleReverse}
                          className="h-7 px-2 text-xs text-emerald-800 hover:text-red-700 hover:bg-red-50"
                          title="Record a controlled reversal movement"
                        >
                          Reverse
                        </Button>
                      ) : isAlreadyReversed ? (
                        <span className="text-xs text-emerald-700/60 italic">Reversed</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {movements.length === 0 ? <p className="py-8 text-center text-sm text-emerald-800/70">No movements yet.</p> : null}
        </Card>
      </div>
    </div>
  );
}
