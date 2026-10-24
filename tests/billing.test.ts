import { describe, expect, it } from "vitest";
import { computeBill } from "@/lib/domain/billing";
import { DomainError } from "@/lib/domain/types";
import { demoState, productBySku } from "./helpers";

describe("price and discount calculations", () => {
  it("uses stored selling prices instead of client-submitted totals", () => {
    const state = demoState();
    const sugar = productBySku(state, "DEMO-SUGAR-001");
    const bill = computeBill(state.products, state.offers, {
      items: [{ productId: sugar.id, quantity: 2 }],
      billDiscountType: "none",
      billDiscountValue: 0,
    });
    expect(bill.subtotal).toBe(98);
    expect(bill.total).toBe(98);
    expect(bill.lines[0]?.unitPrice).toBe(sugar.sellingPrice);
  });

  it("applies a percentage bill discount and never goes negative", () => {
    const state = demoState();
    const sugar = productBySku(state, "DEMO-SUGAR-001");
    const bill = computeBill(state.products, state.offers, {
      items: [{ productId: sugar.id, quantity: 2 }],
      billDiscountType: "percent",
      billDiscountValue: 50,
    });
    expect(bill.billDiscount).toBe(49);
    expect(bill.total).toBe(49);
  });

  it("rejects a fixed discount larger than the payable amount", () => {
    const state = demoState();
    const sugar = productBySku(state, "DEMO-SUGAR-001");
    expect(() =>
      computeBill(state.products, state.offers, {
        items: [{ productId: sugar.id, quantity: 1 }],
        billDiscountType: "fixed",
        billDiscountValue: 1000,
      }),
    ).toThrow(DomainError);
  });

  it("rejects invalid quantities", () => {
    const state = demoState();
    const sugar = productBySku(state, "DEMO-SUGAR-001");
    expect(() =>
      computeBill(state.products, state.offers, {
        items: [{ productId: sugar.id, quantity: 0 }],
        billDiscountType: "none",
        billDiscountValue: 0,
      }),
    ).toThrow(/greater than zero/);
  });
});
