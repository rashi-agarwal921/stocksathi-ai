import { describe, expect, it } from "vitest";
import { finalizeSale } from "@/lib/domain/finalize-sale";
import { dashboardSummary, salesReport } from "@/lib/domain/summaries";
import { demoState, productBySku } from "./helpers";

describe("sales summaries", () => {
  it("derives dashboard metrics from stored sales rather than hardcoded values", () => {
    const seeded = demoState();
    const empty = dashboardSummary(seeded);
    expect(empty.todayNetSales).toBe(0);
    expect(empty.todayBills).toBe(0);

    const sugar = productBySku(seeded, "DEMO-SUGAR-001");
    const sold = finalizeSale(seeded, {
      items: [{ productId: sugar.id, quantity: 2 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "summary-1",
    }).state;
    const summary = dashboardSummary(sold);
    expect(summary.todayBills).toBe(1);
    expect(summary.todayNetSales).toBe(98);
    expect(summary.bestSellers[0]?.sku).toBe("DEMO-SUGAR-001");
  });

  it("separates gross, discounts, net, and profit when cost is known", () => {
    const state = demoState();
    const sugar = productBySku(state, "DEMO-SUGAR-001");
    const sold = finalizeSale(state, {
      items: [{ productId: sugar.id, quantity: 2 }],
      billDiscountType: "percent",
      billDiscountValue: 10,
      idempotencyKey: "summary-2",
    }).state;
    const report = salesReport(sold);
    expect(report.grossSales).toBe(98);
    expect(report.discounts).toBe(9.8);
    expect(report.netSales).toBe(88.2);
    expect(report.profitEstimate).toBe(4.2);
    expect(report.costReliable).toBe(true);
  });
});
