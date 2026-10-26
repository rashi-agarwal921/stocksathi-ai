"use client";

import { Badge, Card } from "@/components/ui/card";
import { api } from "@/lib/client";
import { formatINR } from "@/lib/utils";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Dashboard = {
  todayNetSales: number;
  todayGrossSales: number;
  todayDiscounts: number;
  todayBills: number;
  productsInStock: number;
  lowStock: Array<{ id: string; name: string; currentStock: number; minStock: number; unit: string }>;
  replenishment: Array<{ id: string; name: string; currentStock: number; minStock: number; unit: string }>;
  recentTransactions: Array<{ id: string; invoiceNumber: string; total: number; createdAt: string }>;
  bestSellers: Array<{ name: string; quantity: number; revenue: number }>;
  trend: Array<{ date: string; netSales: number }>;
};

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api<Dashboard>("/api/dashboard")
      .then(setData)
      .catch((err: Error) => {
        if (err.message.includes("Authentication required") || err.message.includes("UNAUTHENTICATED")) {
          router.push("/login");
          return;
        }
        setError(err.message);
      });
  }, [router]);

  if (error) return <p className="text-red-700">{error}</p>;
  if (!data) return <p className="text-emerald-900/70">Loading dashboard…</p>;

  const metrics = [
    { label: "Today's net sales", value: formatINR(data.todayNetSales) },
    { label: "Bills today", value: String(data.todayBills) },
    { label: "Products in stock", value: String(data.productsInStock) },
    { label: "Low-stock alerts", value: String(data.lowStock.length) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Dashboard</h1>
        <p className="text-sm text-emerald-800/70">Live totals from stored sales and inventory.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <Card key={metric.label} className="p-5">
            <p className="text-sm text-emerald-800/70">{metric.label}</p>
            <p className="mt-2 text-2xl font-semibold">{metric.value}</p>
          </Card>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-3">
        <Card className="p-5 xl:col-span-2">
          <h2 className="mb-4 font-medium">7-day sales trend</h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.trend}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Line type="monotone" dataKey="netSales" stroke="#047857" strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-medium">Best sellers</h2>
          {data.bestSellers.length === 0 ? (
            <p className="text-sm text-emerald-800/70">No sales recorded yet.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {data.bestSellers.map((item) => (
                <li key={item.name} className="flex justify-between gap-3">
                  <span>{item.name}</span>
                  <span>
                    {item.quantity} · {formatINR(item.revenue)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <h2 className="mb-3 font-medium">Recent transactions</h2>
          {data.recentTransactions.length === 0 ? (
            <p className="text-sm text-emerald-800/70">Finalize a bill in POS to see activity.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {data.recentTransactions.map((sale) => (
                <li key={sale.id} className="flex justify-between">
                  <span>{sale.invoiceNumber}</span>
                  <span>{formatINR(sale.total)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="p-5">
          <h2 className="mb-3 font-medium">Needs replenishment</h2>
          {data.replenishment.length === 0 ? (
            <p className="text-sm text-emerald-800/70">All active products are above minimum stock.</p>
          ) : (
            <ul className="space-y-3 text-sm">
              {data.replenishment.map((product) => (
                <li key={product.id} className="flex items-center justify-between gap-3">
                  <span>{product.name}</span>
                  <Badge tone="warning">
                    {product.currentStock}/{product.minStock} {product.unit}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
