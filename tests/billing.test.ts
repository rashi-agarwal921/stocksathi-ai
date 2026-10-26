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

  it("strictly enforces minimum quantity thresholds: rejects below threshold and applies at or above threshold", () => {
    const state = demoState();
    // Rice priced at ₹1 per kg for exact quantity-threshold testing
    const bulkRice = {
      ...productBySku(state, "DEMO-SUGAR-001"),
      id: "rice-bulk-test-id",
      name: "Basmati Rice 1kg",
      unit: "kg" as const,
      sellingPrice: 1,
      currentStock: 100,
    };
    state.products.push(bulkRice);

    // Offer requires minimum 30 units (e.g. 30 kg @ ₹1 = ₹30 threshold)
    const bulkOffer = {
      id: "bulk-rice-offer-30",
      name: "Bulk Rice 10% Off (Min 30 kg)",
      type: "percentage" as const,
      percentOff: 10,
      amountOff: null,
      buyQty: null,
      getQty: null,
      appliesToProductId: bulkRice.id,
      minPurchase: 30, // 30 units requirement
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-12-31T23:59:59.000Z",
      active: true,
      stackable: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    state.offers.push(bulkOffer);

    // 1. Below threshold: 3 kg must be rejected
    const bill3 = computeBill(state.products, state.offers, {
      items: [{ productId: bulkRice.id, quantity: 3 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: bulkOffer.id,
    });
    expect(bill3.subtotal).toBe(3);
    expect(bill3.offerDiscount).toBe(0);
    expect(bill3.offerNotice).toContain("requires a minimum purchase of ₹30");

    // 2. Below threshold: 29 kg must be rejected
    const bill29 = computeBill(state.products, state.offers, {
      items: [{ productId: bulkRice.id, quantity: 29 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: bulkOffer.id,
    });
    expect(bill29.subtotal).toBe(29);
    expect(bill29.offerDiscount).toBe(0);
    expect(bill29.offerNotice).toContain("requires a minimum purchase of ₹30");

    // 3. Exactly at threshold: 30 kg must be accepted
    const bill30 = computeBill(state.products, state.offers, {
      items: [{ productId: bulkRice.id, quantity: 30 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: bulkOffer.id,
    });
    expect(bill30.subtotal).toBe(30);
    expect(bill30.offerDiscount).toBe(3); // 10% of 30
    expect(bill30.total).toBe(27);
    expect(bill30.offerNotice).toBeNull();

    // 4. Above threshold: 32 kg must be accepted
    const bill32 = computeBill(state.products, state.offers, {
      items: [{ productId: bulkRice.id, quantity: 32 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: bulkOffer.id,
    });
    expect(bill32.subtotal).toBe(32);
    expect(bill32.offerDiscount).toBe(3.2); // 10% of 32
    expect(bill32.total).toBe(28.8);
    expect(bill32.offerNotice).toBeNull();
  });

  it("strictly enforces minimum quantity = 10: quantity 9 gets NO discount, while 10 and 12 qualify", () => {
    const state = demoState();
    const wheatFlour = {
      ...productBySku(state, "DEMO-ATTA-001"),
      id: "wheat-bulk-test-10",
      name: "Wheat Flour 1kg",
      unit: "kg" as const,
      sellingPrice: 1, // ₹1/kg so quantity equals purchase total
      currentStock: 100,
    };
    state.products.push(wheatFlour);

    const min10Offer = {
      id: "bulk-wheat-offer-10",
      name: "Bulk Atta 15% Off (Min 10 kg)",
      type: "percentage" as const,
      percentOff: 15,
      amountOff: null,
      buyQty: null,
      getQty: null,
      appliesToProductId: wheatFlour.id,
      minPurchase: 10, // Minimum quantity 10 units threshold
      startsAt: "2026-01-01T00:00:00.000Z",
      endsAt: "2026-12-31T23:59:59.000Z",
      active: true,
      stackable: false,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    state.offers.push(min10Offer);

    // 1. Below threshold: quantity 9 gets NO discount
    const bill9 = computeBill(state.products, state.offers, {
      items: [{ productId: wheatFlour.id, quantity: 9 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: min10Offer.id,
    });
    expect(bill9.subtotal).toBe(9);
    expect(bill9.offerDiscount).toBe(0);
    expect(bill9.total).toBe(9);
    expect(bill9.offerNotice).toContain("requires a minimum purchase of ₹10");

    // 2. Exactly at threshold: quantity 10 qualifies
    const bill10 = computeBill(state.products, state.offers, {
      items: [{ productId: wheatFlour.id, quantity: 10 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: min10Offer.id,
    });
    expect(bill10.subtotal).toBe(10);
    expect(bill10.offerDiscount).toBe(1.5); // 15% of 10
    expect(bill10.total).toBe(8.5);
    expect(bill10.offerNotice).toBeNull();

    // 3. Above threshold: quantity 12 qualifies
    const bill12 = computeBill(state.products, state.offers, {
      items: [{ productId: wheatFlour.id, quantity: 12 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: min10Offer.id,
    });
    expect(bill12.subtotal).toBe(12);
    expect(bill12.offerDiscount).toBe(1.8); // 15% of 12
    expect(bill12.total).toBe(10.2);
    expect(bill12.offerNotice).toBeNull();
  });
});
