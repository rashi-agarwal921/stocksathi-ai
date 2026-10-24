import { describe, expect, it } from "vitest";
import { finalizeSale, returnSaleItems } from "@/lib/domain/finalize-sale";
import { DomainError } from "@/lib/domain/types";
import { demoState, productBySku } from "./helpers";

describe("stock deduction", () => {
  it("deducts stock only after a successful finalize", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    const before = soap.currentStock;
    const result = finalizeSale(state, {
      items: [{ productId: soap.id, quantity: 1 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "sale-1",
    });
    expect(productBySku(result.state, "DEMO-SOAP-001").currentStock).toBe(before - 1);
    expect(result.state.movements.some((entry) => entry.type === "sale" && entry.referenceSaleId === result.sale.id)).toBe(true);
  });

  it("rejects insufficient stock and leaves the original state unchanged", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    const snapshot = structuredClone(state);
    expect(() =>
      finalizeSale(state, {
        items: [{ productId: soap.id, quantity: soap.currentStock + 5 }],
        billDiscountType: "none",
        billDiscountValue: 0,
        idempotencyKey: "too-many",
      }),
    ).toThrow(DomainError);
    expect(state).toEqual(snapshot);
  });

  it("replays duplicate submissions without deducting twice", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    const first = finalizeSale(state, {
      items: [{ productId: soap.id, quantity: 1 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "dup-key",
    });
    const second = finalizeSale(first.state, {
      items: [{ productId: soap.id, quantity: 1 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "dup-key",
    });
    expect(second.replayed).toBe(true);
    expect(second.sale.invoiceNumber).toBe(first.sale.invoiceNumber);
    expect(productBySku(second.state, "DEMO-SOAP-001").currentStock).toBe(productBySku(first.state, "DEMO-SOAP-001").currentStock);
    expect(second.state.sales.filter((sale) => sale.idempotencyKey === "dup-key")).toHaveLength(1);
  });

  it("rolls back conceptually when validation fails after a successful sale is not persisted", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    try {
      finalizeSale(state, {
        items: [{ productId: soap.id, quantity: 0 }],
        billDiscountType: "none",
        billDiscountValue: 0,
        idempotencyKey: "fail",
      });
    } catch {
      expect(productBySku(state, "DEMO-SOAP-001").currentStock).toBe(soap.currentStock);
      expect(state.sales).toHaveLength(0);
    }
  });

  it("handles concurrent stock contention where remaining stock only fulfills the first request", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    expect(soap.currentStock).toBe(3);

    // Two sales competing for 2 units each when only 3 exist
    const sale1 = finalizeSale(state, {
      items: [{ productId: soap.id, quantity: 2 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "concurrent-1",
    });
    expect(productBySku(sale1.state, "DEMO-SOAP-001").currentStock).toBe(1);

    // The second sale tries to take 2 from the updated state, which must fail
    expect(() =>
      finalizeSale(sale1.state, {
        items: [{ productId: soap.id, quantity: 2 }],
        billDiscountType: "none",
        billDiscountValue: 0,
        idempotencyKey: "concurrent-2",
      }),
    ).toThrow(DomainError);

    // State remains with 1 unit and exactly 1 finalized sale
    expect(productBySku(sale1.state, "DEMO-SOAP-001").currentStock).toBe(1);
    expect(sale1.state.sales).toHaveLength(1);
  });

  it("validates returns strictly and restores stock correctly", () => {
    const state = demoState();
    const soap = productBySku(state, "DEMO-SOAP-001");
    const saleResult = finalizeSale(state, {
      items: [{ productId: soap.id, quantity: 2 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "sale-for-return",
    });

    const stockAfterSale = productBySku(saleResult.state, "DEMO-SOAP-001").currentStock;
    expect(stockAfterSale).toBe(soap.currentStock - 2);

    // 1. Rejects return with empty reason
    expect(() =>
      returnSaleItems(saleResult.state, saleResult.sale.id, [{ productId: soap.id, quantity: 1 }], "   ")
    ).toThrow(/reason is required/i);

    // 2. Rejects return with zero or negative quantity
    expect(() =>
      returnSaleItems(saleResult.state, saleResult.sale.id, [{ productId: soap.id, quantity: 0 }], "Defective")
    ).toThrow(/greater than zero/i);

    // 3. Rejects return quantity exceeding sold quantity
    expect(() =>
      returnSaleItems(saleResult.state, saleResult.sale.id, [{ productId: soap.id, quantity: 3 }], "Over-return")
    ).toThrow(/more units than sold/i);

    // 4. Successfully records partial return of 1 unit
    const returnedState = returnSaleItems(
      saleResult.state,
      saleResult.sale.id,
      [{ productId: soap.id, quantity: 1 }],
      "Customer returned 1 packet",
      "idemp-return-1",
    );
    expect(productBySku(returnedState, "DEMO-SOAP-001").currentStock).toBe(stockAfterSale + 1);

    // 5. Duplicate return with same idempotencyKey is replayed safely
    const replayedReturn = returnSaleItems(
      returnedState,
      saleResult.sale.id,
      [{ productId: soap.id, quantity: 1 }],
      "Customer returned 1 packet",
      "idemp-return-1",
    );
    expect(productBySku(replayedReturn, "DEMO-SOAP-001").currentStock).toBe(stockAfterSale + 1);

    // 6. Cannot return more than remaining 1 unit
    expect(() =>
      returnSaleItems(
        returnedState,
        saleResult.sale.id,
        [{ productId: soap.id, quantity: 2 }],
        "Excess return",
      )
    ).toThrow(/more units than sold/i);
  });
});
