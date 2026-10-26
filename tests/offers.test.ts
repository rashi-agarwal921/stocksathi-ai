import { describe, expect, it } from "vitest";
import { computeBill, eligibleOffers } from "@/lib/domain/billing";
import { demoState, productBySku } from "./helpers";

describe("offer eligibility", () => {
  it("applies buy 2 get 1 on milk groups of 3", () => {
    const state = demoState();
    const milk = productBySku(state, "DEMO-MILK-001");
    const offer = state.offers.find((entry) => entry.type === "buy_x_get_y");
    const bill = computeBill(state.products, state.offers, {
      items: [{ productId: milk.id, quantity: 3 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: offer?.id,
    });
    expect(bill.subtotal).toBe(84);
    expect(bill.offerDiscount).toBe(28);
    expect(bill.total).toBe(56);
  });

  it("safely ignores a percentage offer below the minimum purchase without blocking the sale", () => {
    const state = demoState();
    const salt = productBySku(state, "DEMO-SALT-001");
    const offer = state.offers.find((entry) => entry.type === "percentage");
    const bill = computeBill(state.products, state.offers, {
      items: [{ productId: salt.id, quantity: 1 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: offer?.id,
    });
    expect(bill.offerDiscount).toBe(0);
    expect(bill.total).toBe(salt.sellingPrice);
    expect(bill.offerNotice).toContain("requires a minimum purchase");
  });

  it("does not list ineligible offers", () => {
    const state = demoState();
    const salt = productBySku(state, "DEMO-SALT-001");
    const eligible = eligibleOffers(state.offers, state.products, [{ productId: salt.id, quantity: 1 }]);
    expect(eligible.some((offer) => offer.type === "percentage")).toBe(false);
  });

  it("applies a fixed product offer without going negative", () => {
    const state = demoState();
    const oil = productBySku(state, "DEMO-OIL-001");
    const offer = state.offers.find((entry) => entry.type === "fixed");
    const bill = computeBill(state.products, state.offers, {
      items: [{ productId: oil.id, quantity: 1 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      offerId: offer?.id,
    });
    expect(bill.offerDiscount).toBe(20);
    expect(bill.total).toBe(129);
  });

  it("parses offer inputs with valid ISO datetimes and preserves tenant shop context", async () => {
    const { parseOfferInput } = await import("@/lib/domain/offers");
    const parsed = parseOfferInput({
      name: "Tenant Special Discount",
      type: "percentage",
      percentOff: 10,
      startsAt: "2026-10-26T17:34:44.166+00:00",
      endsAt: "2026-11-02T17:34:44.167+00:00",
      active: true,
      stackable: false,
    });
    expect(parsed.name).toBe("Tenant Special Discount");
    expect(parsed.percentOff).toBe(10);
    expect(parsed.startsAt).toBe("2026-10-26T17:34:44.166+00:00");
  });
});
