"use client";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Label, Textarea } from "@/components/ui/field";
import { api } from "@/lib/client";
import type { Sale, SaleItem } from "@/lib/domain/types";
import { formatINR } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";

type Summary = {
  bills: number;
  unitsSold: number;
  grossSales: number;
  discounts: number;
  netSales: number;
  profitEstimate: number | null;
  costReliable: boolean;
  sales: Sale[];
  items: SaleItem[];
};

export default function SalesPage() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [query, setQuery] = useState("");
  const [data, setData] = useState<Summary | null>(null);
  const [selected, setSelected] = useState<{
    sale: Sale;
    items: SaleItem[];
    settings?: { storeName: string; address: string; phone: string; gstin: string };
  } | null>(null);
  const [returnQty, setReturnQty] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  async function load() {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    setData(await api<Summary>(`/api/sales?${params.toString()}`));
  }

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    api<Summary>(`/api/sales?${params.toString()}`)
      .then((res) => {
        if (!active) return;
        setData(res);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [from, to]);

  const filtered = useMemo(() => {
    if (!data) return [];
    const q = query.toLowerCase();
    return data.sales.filter((sale) => sale.invoiceNumber.toLowerCase().includes(q) || sale.id.includes(q));
  }, [data, query]);

  function escapeCsvCell(cell: string): string {
    if (cell.includes(",") || cell.includes('"') || cell.includes("\n") || cell.includes("\r")) {
      return `"${cell.replace(/"/g, '""')}"`;
    }
    return cell;
  }

  function exportCsv() {
    if (!data) return;
    const headers = ["Invoice Number", "Date & Time", "Gross (₹)", "Discounts (₹)", "Net Total (₹)"];
    const rows = [
      headers,
      ...filtered.map((sale) => [
        sale.invoiceNumber,
        new Date(sale.createdAt).toISOString(),
        sale.subtotal.toFixed(2),
        (sale.offerDiscount + sale.billDiscount).toFixed(2),
        sale.total.toFixed(2),
      ]),
    ];
    const csvContent = rows.map((row) => row.map(escapeCsvCell).join(",")).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `stocksathi-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function openSale(id: string) {
    try {
      setError("");
      setMessage("");
      const detail = await api<{ sale: Sale; items: SaleItem[]; settings?: { storeName: string; address: string; phone: string; gstin: string } }>(`/api/sales/${id}`);
      setSelected(detail);
      setReturnQty(Object.fromEntries(detail.items.map((item) => [item.productId, ""])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bill details");
    }
  }

  async function submitReturn() {
    if (!selected) return;
    setError("");
    setMessage("");

    const quantities = Object.entries(returnQty)
      .filter(([, value]) => Number(value) > 0)
      .map(([productId, quantity]) => ({ productId, quantity: Number(quantity) }));

    if (quantities.length === 0) {
      setError("Please specify a return quantity greater than zero for at least one item.");
      return;
    }

    if (!reason.trim()) {
      setError("A non-empty reason is required for returns.");
      return;
    }

    // Confirmation prompt before submitting
    const totalQty = quantities.reduce((sum, q) => sum + q.quantity, 0);
    const confirmed = window.confirm(
      `Confirm return for ${selected.sale.invoiceNumber}?\n\nItems to return: ${totalQty} units\nReason: "${reason.trim()}"\n\nStock will be increased accordingly.`
    );
    if (!confirmed) return;

    try {
      await api(`/api/sales/${selected.sale.id}/return`, {
        method: "POST",
        body: JSON.stringify({ quantities, reason: reason.trim(), idempotencyKey: crypto.randomUUID() }),
      });
      setMessage("Return recorded and stock increased successfully.");
      setReason("");
      setReturnQty(Object.fromEntries(selected.items.map((item) => [item.productId, ""])));
      await load();
      // Re-fetch selected sale detail
      await openSale(selected.sale.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Return failed");
    }
  }

  async function printBill(saleId: string) {
    try {
      setError("");
      setMessage("");
      let currentDetail = selected;
      if (!currentDetail || currentDetail.sale.id !== saleId) {
        currentDetail = await api<{
          sale: Sale;
          items: SaleItem[];
          settings?: { storeName: string; address: string; phone: string; gstin: string };
        }>(`/api/sales/${saleId}`);
        setSelected(currentDetail);
        setReturnQty(Object.fromEntries(currentDetail.items.map((item) => [item.productId, ""])));
      }
      setTimeout(() => {
        window.print();
      }, 50);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bill for printing");
    }
  }

  if (!data) return <p>{error || "Loading sales…"}</p>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 no-print-in-invoice">
        <div>
          <h1 className="text-2xl font-semibold">Sales history</h1>
          <p className="text-sm text-emerald-800/70">Gross, discounts, and net are stored values from finalized bills.</p>
        </div>
        <Button type="button" variant="secondary" onClick={exportCsv}>
          Export CSV
        </Button>
      </div>
      {message ? <p className="text-sm text-emerald-800 no-print-in-invoice">{message}</p> : null}
      {error ? <p className="text-sm text-red-700 no-print-in-invoice">{error}</p> : null}
      <div className="grid gap-4 md:grid-cols-4 no-print-in-invoice">
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">Gross sales</p>
          <p className="text-xl font-semibold">{formatINR(data.grossSales)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">Discounts</p>
          <p className="text-xl font-semibold">{formatINR(data.discounts)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">Net sales</p>
          <p className="text-xl font-semibold">{formatINR(data.netSales)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-sm text-emerald-800/70">Profit estimate</p>
          <p className="text-xl font-semibold">
            {data.costReliable && data.profitEstimate !== null ? formatINR(data.profitEstimate) : "Not reliable"}
          </p>
        </Card>
      </div>
      <Card className="p-4 no-print-in-invoice">
        <div className="mb-4 grid gap-3 md:grid-cols-3">
          <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search invoice" />
          <Input type="date" value={from} onChange={(event) => setFrom(event.target.value)} />
          <Input type="date" value={to} onChange={(event) => setTo(event.target.value)} />
        </div>
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-emerald-800/70">
              <tr>
                <th className="py-2">Invoice</th>
                <th>Date</th>
                <th>Net</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.map((sale) => (
                <tr key={sale.id} className="border-t border-emerald-50">
                  <td className="py-2">{sale.invoiceNumber}</td>
                  <td>{new Date(sale.createdAt).toLocaleString("en-IN")}</td>
                  <td>{formatINR(sale.total)}</td>
                  <td className="text-right">
                    <div className="flex items-center justify-end gap-2">
                      <Button type="button" variant="secondary" onClick={() => openSale(sale.id)}>
                        View
                      </Button>
                      <Button type="button" variant="secondary" onClick={() => printBill(sale.id)}>
                        Print Bill
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filtered.length === 0 ? <p className="py-8 text-center text-sm text-emerald-800/70">No bills in this range.</p> : null}
        </div>
      </Card>
      {selected ? (
        <Card className="p-6 space-y-4 printable-invoice border border-emerald-100 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-emerald-100 pb-3">
            <div>
              <div className="text-sm font-semibold tracking-wide uppercase text-emerald-900">
                {selected.settings?.storeName || "StockSathi Grocery Store"}
              </div>
              {selected.settings?.address || selected.settings?.phone || selected.settings?.gstin ? (
                <div className="text-xs text-emerald-800/80 mt-0.5">
                  {selected.settings.address ? <span>{selected.settings.address}</span> : null}
                  {selected.settings.phone ? <span> · Phone: {selected.settings.phone}</span> : null}
                  {selected.settings.gstin ? <span> · GSTIN: {selected.settings.gstin}</span> : null}
                </div>
              ) : null}
              <div className="mt-2 flex items-center gap-2">
                <h2 className="text-base font-bold text-emerald-950 font-mono">Invoice #{selected.sale.invoiceNumber}</h2>
              </div>
              <p className="text-xs text-emerald-800/70">{new Date(selected.sale.createdAt).toLocaleString("en-IN")}</p>
            </div>
            <div className="flex items-center gap-2 no-print">
              <Button type="button" variant="secondary" onClick={() => window.print()}>
                Print Bill
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs uppercase text-emerald-800/70">
                <th className="py-2">Item</th>
                <th>Qty</th>
                <th>Unit Price</th>
                {selected.items.some((i) => i.lineDiscount > 0) ? <th>Line Disc.</th> : null}
                <th className="text-right">Line Total</th>
                <th className="no-print text-right">Return Qty</th>
              </tr>
            </thead>
            <tbody>
              {selected.items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-xs text-emerald-800/60">
                    No items recorded for this invoice.
                  </td>
                </tr>
              ) : (
                selected.items.map((item) => (
                  <tr key={item.id} className="border-t">
                    <td className="py-2">
                      <div className="font-medium text-emerald-950">{item.productNameSnapshot}</div>
                      {item.skuSnapshot ? <div className="text-xs text-emerald-800/60 font-mono">{item.skuSnapshot}</div> : null}
                    </td>
                    <td>{item.quantity}</td>
                    <td>{formatINR(item.unitPriceSnapshot)}</td>
                    {selected.items.some((i) => i.lineDiscount > 0) ? (
                      <td className="text-xs text-emerald-700">
                        {item.lineDiscount > 0 ? `-${formatINR(item.lineDiscount)}` : "—"}
                      </td>
                    ) : null}
                    <td className="text-right font-medium">{formatINR(item.lineTotal)}</td>
                    <td className="no-print text-right">
                      <Input
                        className="w-20 text-xs ml-auto inline-block"
                        type="number"
                        min={0}
                        max={item.quantity}
                        placeholder="0"
                        value={returnQty[item.productId] ?? ""}
                        onChange={(event) => setReturnQty({ ...returnQty, [item.productId]: event.target.value })}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>

          <div className="border-t border-emerald-100 pt-3 text-sm space-y-1">
            <div className="flex justify-between text-xs text-emerald-900">
              <span>Subtotal (Gross):</span>
              <span>{formatINR(selected.sale.subtotal)}</span>
            </div>
            {selected.sale.offerDiscount > 0 ? (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>
                  Offer Discount {selected.sale.offerNameSnapshot ? `(${selected.sale.offerNameSnapshot})` : ""}:
                </span>
                <span>-{formatINR(selected.sale.offerDiscount)}</span>
              </div>
            ) : null}
            {selected.sale.billDiscount > 0 ? (
              <div className="flex justify-between text-xs text-emerald-700">
                <span>
                  Bill Discount ({selected.sale.billDiscountType === "percent" ? `${selected.sale.billDiscountValue}%` : "Fixed"}):
                </span>
                <span>-{formatINR(selected.sale.billDiscount)}</span>
              </div>
            ) : null}
            <div className="flex justify-between font-semibold text-base text-emerald-950 border-t border-emerald-100 pt-2">
              <span>Final Total (Net):</span>
              <span>{formatINR(selected.sale.total)}</span>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-100 bg-emerald-50/40 p-4 space-y-3 no-print">
            <h3 className="font-medium text-sm text-emerald-950">Record Return</h3>
            <p className="text-xs text-emerald-800/70">
              Specify the quantity to return above and enter a mandatory reason. Stock will be restored atomically.
            </p>
            <div>
              <Label htmlFor="return-reason" className="text-xs">Return Reason (Required)</Label>
              <Textarea
                id="return-reason"
                placeholder="e.g., Customer returned unopened packet due to expiry concerns"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                className="text-xs bg-white"
              />
            </div>
            <Button type="button" variant="secondary" onClick={submitReturn}>
              Record Return
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
