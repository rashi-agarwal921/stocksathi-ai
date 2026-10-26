"use client";

import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { api } from "@/lib/client";
import { formatINR, formatQty } from "@/lib/utils";
import type { Offer, Product, Sale, SaleItem } from "@/lib/domain/types";
import { useEffect, useMemo, useState } from "react";

type CartItem = { product: Product; quantity: number };
type Preview = {
  subtotal: number;
  offerDiscount: number;
  billDiscount: number;
  total: number;
  eligibleOffers: Offer[];
  offerNotice?: string | null;
  lines: Array<{ productId: string; lineTotal: number; lineDiscount: number; unitPrice: number }>;
};

export default function PosPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState("");
  const [cart, setCart] = useState<CartItem[]>([]);
  const [discountType, setDiscountType] = useState<"none" | "percent" | "fixed">("none");
  const [discountValue, setDiscountValue] = useState("0");
  const [offerId, setOfferId] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [message, setMessage] = useState("");
  const [receipt, setReceipt] = useState<{ sale: Sale; items: SaleItem[] } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ products: Product[] }>("/api/products")
      .then((data) => setProducts(data.products))
      .catch((err: Error) => setMessage(err.message));
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return products.filter(
      (product) =>
        product.status === "active" &&
        [product.name, product.sku, product.barcode ?? ""].join(" ").toLowerCase().includes(q),
    );
  }, [products, query]);

  const payload = useMemo(
    () => ({
      items: cart.map((item) => ({ productId: item.product.id, quantity: item.quantity })),
      billDiscountType: discountType,
      billDiscountValue: Number(discountValue || 0),
      offerId: offerId || null,
    }),
    [cart, discountType, discountValue, offerId],
  );

  useEffect(() => {
    if (!cart.length) {
      const resetTimer = setTimeout(() => {
        setPreview(null);
        setPreviewError("");
      }, 0);
      return () => clearTimeout(resetTimer);
    }
    const timer = setTimeout(() => {
      api<Preview>("/api/sales/preview", { method: "POST", body: JSON.stringify(payload) })
        .then((data) => {
          setPreview(data);
          setPreviewError("");
        })
        .catch((err: Error) => {
          setPreview(null);
          setPreviewError(err.message);
        });
    }, 200);
    return () => clearTimeout(timer);
  }, [payload, cart.length]);

  function addProduct(product: Product) {
    setCart((current) => {
      const existing = current.find((item) => item.product.id === product.id);
      const nextQty = (existing?.quantity ?? 0) + 1;
      if (nextQty > product.currentStock) {
        setMessage(`Only ${formatQty(product.currentStock, product.unit)} available`);
        return current;
      }
      setMessage("");
      if (existing) {
        return current.map((item) => (item.product.id === product.id ? { ...item, quantity: nextQty } : item));
      }
      return [...current, { product, quantity: 1 }];
    });
  }

  function updateQty(productId: string, quantity: number) {
    setCart((current) =>
      current
        .map((item) => (item.product.id === productId ? { ...item, quantity } : item))
        .filter((item) => item.quantity > 0),
    );
  }

  async function checkout() {
    setBusy(true);
    setMessage("");
    try {
      const result = await api<{ sale: Sale; items: SaleItem[]; replayed: boolean }>("/api/sales", {
        method: "POST",
        body: JSON.stringify({ ...payload, idempotencyKey: crypto.randomUUID() }),
      });
      setReceipt(result);
      setCart([]);
      setDiscountType("none");
      setDiscountValue("0");
      setOfferId("");
      const refreshed = await api<{ products: Product[] }>("/api/products");
      setProducts(refreshed.products);
      setMessage(result.replayed ? "Existing bill replayed; stock was not deducted twice." : "Sale finalized.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Checkout failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">POS Billing</h1>
        <p className="text-sm text-emerald-800/70">Prices and totals are calculated on the server before stock is deducted.</p>
      </div>
      {message ? <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm">{message}</p> : null}
      <div className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <Card className="p-4">
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, SKU, or barcode" />
          <div className="mt-4 max-h-[32rem] overflow-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-emerald-800/70">
                <tr>
                  <th className="py-2">Product</th>
                  <th>Stock</th>
                  <th>Price</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((product) => (
                  <tr key={product.id} className="border-t border-emerald-50">
                    <td className="py-2">
                      <div className="font-medium">{product.name}</div>
                      <div className="text-xs text-emerald-800/60">{product.sku}</div>
                    </td>
                    <td>{formatQty(product.currentStock, product.unit)}</td>
                    <td>{formatINR(product.sellingPrice)}</td>
                    <td>
                      <Button type="button" onClick={() => addProduct(product)} disabled={product.currentStock <= 0}>
                        Add
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 ? <p className="py-8 text-center text-sm text-emerald-800/70">No matching products.</p> : null}
          </div>
        </Card>
        <Card className="p-4 space-y-4">
          <h2 className="font-medium">Cart</h2>
          {cart.length === 0 ? (
            <p className="text-sm text-emerald-800/70">Search and add products to start a bill.</p>
          ) : (
            cart.map((item) => (
              <div key={item.product.id} className="flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-medium">{item.product.name}</p>
                  <p className="text-xs text-emerald-800/60">{formatINR(item.product.sellingPrice)} each</p>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min={1}
                    max={item.product.currentStock}
                    value={item.quantity}
                    className="w-20"
                    onChange={(event) => updateQty(item.product.id, Number(event.target.value))}
                  />
                  <Button type="button" variant="ghost" onClick={() => updateQty(item.product.id, 0)}>
                    Remove
                  </Button>
                </div>
              </div>
            ))
          )}
          <div className="grid gap-3">
            <div>
              <Label htmlFor="offer">Eligible offer</Label>
              <Select id="offer" value={offerId} onChange={(event) => setOfferId(event.target.value)}>
                <option value="">No offer</option>
                {(preview?.eligibleOffers ?? []).map((offer) => (
                  <option key={offer.id} value={offer.id}>
                    {offer.name}
                  </option>
                ))}
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="discountType">Extra discount</Label>
                <Select
                  id="discountType"
                  value={discountType}
                  onChange={(event) => setDiscountType(event.target.value as typeof discountType)}
                >
                  <option value="none">None</option>
                  <option value="percent">Percent</option>
                  <option value="fixed">Fixed amount</option>
                </Select>
              </div>
              <div>
                <Label htmlFor="discountValue">Value</Label>
                <Input
                  id="discountValue"
                  type="number"
                  min={0}
                  value={discountValue}
                  disabled={discountType === "none"}
                  onChange={(event) => setDiscountValue(event.target.value)}
                />
              </div>
            </div>
          </div>
          {previewError ? <p className="text-sm text-red-700">{previewError}</p> : null}
          {preview ? (
            <div className="space-y-1 rounded-xl bg-emerald-50 p-3 text-sm">
              {preview.offerNotice ? (
                <div className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-800 border border-amber-200">
                  {preview.offerNotice}
                </div>
              ) : null}
              <p className="flex justify-between">
                <span>Original</span>
                <span>{formatINR(preview.subtotal)}</span>
              </p>
              <p className="flex justify-between">
                <span>Offer discount</span>
                <span>-{formatINR(preview.offerDiscount)}</span>
              </p>
              <p className="flex justify-between">
                <span>Bill discount</span>
                <span>-{formatINR(preview.billDiscount)}</span>
              </p>
              <p className="flex justify-between font-semibold">
                <span>Final total</span>
                <span>{formatINR(preview.total)}</span>
              </p>
            </div>
          ) : null}
          <Button type="button" className="w-full" disabled={!cart.length || busy || Boolean(previewError)} onClick={checkout}>
            {busy ? "Finalizing…" : "Finalize sale"}
          </Button>
        </Card>
      </div>
      {receipt ? (
        <Card id="receipt" className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold">Receipt {receipt.sale.invoiceNumber}</h2>
            <Button type="button" variant="secondary" className="no-print" onClick={() => window.print()}>
              Print
            </Button>
          </div>
          <p className="text-sm text-emerald-800/70">{new Date(receipt.sale.createdAt).toLocaleString("en-IN")}</p>
          <table className="mt-4 w-full text-sm">
            <thead>
              <tr className="text-left">
                <th>Item</th>
                <th>Qty</th>
                <th>Price</th>
                <th>Total</th>
              </tr>
            </thead>
            <tbody>
              {receipt.items.map((item) => (
                <tr key={item.id} className="border-t">
                  <td>{item.productNameSnapshot}</td>
                  <td>{item.quantity}</td>
                  <td>{formatINR(item.unitPriceSnapshot)}</td>
                  <td>{formatINR(item.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 space-y-1 text-sm">
            <p>Subtotal {formatINR(receipt.sale.subtotal)}</p>
            <p>Discounts {formatINR(receipt.sale.offerDiscount + receipt.sale.billDiscount)}</p>
            <p className="font-semibold">Total {formatINR(receipt.sale.total)}</p>
            {receipt.sale.offerNameSnapshot ? <Badge tone="success">{receipt.sale.offerNameSnapshot}</Badge> : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
