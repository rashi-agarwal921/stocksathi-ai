import { daysUntilExpiry, isLowStock } from "./products";
import type { AppState, Product, Sale } from "./types";
import { roundMoney, startOfDay } from "../utils";

export function dashboardSummary(state: AppState, now = new Date()) {
  const start = startOfDay(now);
  const todaySales = state.sales.filter(
    (sale) => sale.status === "finalized" && new Date(sale.createdAt) >= start,
  );
  const todayItems = state.saleItems.filter((item) => todaySales.some((sale) => sale.id === item.saleId));
  const inStock = state.products.filter((product) => product.status === "active" && product.currentStock > 0);
  const lowStock = state.products.filter(isLowStock);
  const replenishment = [...lowStock].sort((a, b) => a.currentStock - b.currentStock);
  const recent = [...state.sales]
    .filter((sale) => sale.status === "finalized")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, 8);

  return {
    todayNetSales: roundMoney(todaySales.reduce((sum, sale) => sum + sale.total, 0)),
    todayGrossSales: roundMoney(todaySales.reduce((sum, sale) => sum + sale.subtotal, 0)),
    todayDiscounts: roundMoney(todaySales.reduce((sum, sale) => sum + sale.offerDiscount + sale.billDiscount, 0)),
    todayBills: todaySales.length,
    productsInStock: inStock.length,
    lowStock,
    replenishment,
    recentTransactions: recent,
    bestSellers: bestSellers(state, todayItems.length ? todaySales : state.sales),
    trend: salesTrend(state.sales, now),
    approachingExpiry: approachingExpiry(state.products, now),
  };
}

export function salesReport(state: AppState, from?: string, to?: string) {
  const sales = state.sales.filter((sale) => {
    if (sale.status !== "finalized") return false;
    const created = sale.createdAt.slice(0, 10);
    if (from && created < from) return false;
    if (to && created > to) return false;
    return true;
  });
  const items = state.saleItems.filter((item) => sales.some((sale) => sale.id === item.saleId));
  const costKnown = items.every((item) => item.purchasePriceSnapshot >= 0);
  const estimatedCost = roundMoney(
    items.reduce((sum, item) => sum + item.purchasePriceSnapshot * item.quantity, 0),
  );
  const gross = roundMoney(sales.reduce((sum, sale) => sum + sale.subtotal, 0));
  const discounts = roundMoney(sales.reduce((sum, sale) => sum + sale.offerDiscount + sale.billDiscount, 0));
  const net = roundMoney(sales.reduce((sum, sale) => sum + sale.total, 0));
  const unitsSold = items.reduce((sum, item) => sum + item.quantity, 0);

  return {
    bills: sales.length,
    unitsSold,
    grossSales: gross,
    discounts,
    netSales: net,
    profitEstimate: costKnown ? roundMoney(net - estimatedCost) : null,
    costReliable: costKnown && items.some((item) => item.purchasePriceSnapshot > 0),
  };
}

export function assistantFacts(state: AppState, now = new Date()) {
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 7);
  const weekSales = state.sales.filter(
    (sale) => sale.status === "finalized" && new Date(sale.createdAt) >= weekAgo,
  );
  const weekItems = state.saleItems.filter((item) => weekSales.some((sale) => sale.id === item.saleId));
  return {
    generatedAt: now.toISOString(),
    lowStock: state.products.filter(isLowStock).map(productFact),
    approachingExpiry: approachingExpiry(state.products, now).map(productFact),
    bestSellersThisWeek: bestSellers(state, weekSales),
    slowMovers: slowMovers(state, weekItems),
    report: salesReport(state, weekAgo.toISOString().slice(0, 10), now.toISOString().slice(0, 10)),
  };
}

function productFact(product: Product) {
  return {
    name: product.name,
    sku: product.sku,
    stock: product.currentStock,
    minStock: product.minStock,
    unit: product.unit,
    expiryDate: product.expiryDate,
    sellingPrice: product.sellingPrice,
  };
}

function bestSellers(state: AppState, sales: Sale[]) {
  const items = state.saleItems.filter((item) => sales.some((sale) => sale.id === item.saleId));
  const totals = new Map<string, { name: string; sku: string; quantity: number; revenue: number }>();
  for (const item of items) {
    const current = totals.get(item.productId) ?? {
      name: item.productNameSnapshot,
      sku: item.skuSnapshot,
      quantity: 0,
      revenue: 0,
    };
    current.quantity += item.quantity;
    current.revenue = roundMoney(current.revenue + item.lineTotal);
    totals.set(item.productId, current);
  }
  return [...totals.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
}

function slowMovers(state: AppState, weekItems: AppState["saleItems"]) {
  const sold = new Set(weekItems.map((item) => item.productId));
  return state.products
    .filter((product) => product.status === "active" && !sold.has(product.id) && product.currentStock > 0)
    .map(productFact)
    .slice(0, 8);
}

function approachingExpiry(products: Product[], now: Date) {
  return products
    .filter((product) => product.status === "active")
    .map((product) => ({ product, days: daysUntilExpiry(product, now) }))
    .filter((entry) => entry.days !== null && entry.days <= 7)
    .sort((a, b) => (a.days ?? 0) - (b.days ?? 0))
    .map((entry) => entry.product);
}

function salesTrend(sales: Sale[], now: Date) {
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(now);
    day.setDate(now.getDate() - (6 - index));
    const key = day.toISOString().slice(0, 10);
    const net = sales
      .filter((sale) => sale.status === "finalized" && sale.createdAt.slice(0, 10) === key)
      .reduce((sum, sale) => sum + sale.total, 0);
    return { date: key, netSales: roundMoney(net) };
  });
}
