import { describe, expect, it } from "vitest";
import { demoState } from "./helpers";
import { finalizeSale, returnSaleItems } from "@/lib/domain/finalize-sale";
import { movement } from "@/lib/domain/inventory";
import { LOCAL_DEMO_SHOP_ID } from "@/lib/store/seed";
import type { Product } from "@/lib/domain/types";

describe("Local shop-tenancy tagging and backward compatibility", () => {
  it("treats historical records with missing shopId as valid and readable", () => {
    // Simulate historical records without shopId
    const historicalProduct: Product = {
      id: "hist-prod-1",
      name: "Old Biscuit",
      sku: "OLD-BISC-01",
      barcode: null,
      category: "Snacks",
      unit: "pcs",
      purchasePrice: 10,
      sellingPrice: 15,
      currentStock: 20,
      minStock: 5,
      expiryDate: null,
      status: "active",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    expect(historicalProduct.shopId).toBeUndefined();

    // Interpreted fallback to LOCAL_DEMO_SHOP_ID
    const effectiveShopId = historicalProduct.shopId ?? LOCAL_DEMO_SHOP_ID;
    expect(effectiveShopId).toBe(LOCAL_DEMO_SHOP_ID);
  });

  it("assigns LOCAL_DEMO_SHOP_ID to newly finalized local sales, sale items, and movements", () => {
    const state = demoState();
    const product = state.products[0];
    const result = finalizeSale(
      state,
      {
        items: [{ productId: product.id, quantity: 1 }],
        billDiscountType: "none",
        billDiscountValue: 0,
        idempotencyKey: "test-shop-sale-1",
      },
      new Date(),
      LOCAL_DEMO_SHOP_ID,
    );

    expect(result.sale.shopId).toBe(LOCAL_DEMO_SHOP_ID);
    expect(result.items[0].shopId).toBe(LOCAL_DEMO_SHOP_ID);

    const saleMovement = result.state.movements.find(
      (m) => m.referenceSaleId === result.sale.id && m.type === "sale"
    );
    expect(saleMovement).toBeDefined();
    expect(saleMovement?.shopId).toBe(LOCAL_DEMO_SHOP_ID);
  });

  it("passes LOCAL_DEMO_SHOP_ID to return inventory movements", () => {
    const state = demoState();
    const product = state.products[0];
    const saleResult = finalizeSale(
      state,
      {
        items: [{ productId: product.id, quantity: 2 }],
        billDiscountType: "none",
        billDiscountValue: 0,
        idempotencyKey: "test-shop-sale-for-return",
      },
      new Date(),
      LOCAL_DEMO_SHOP_ID,
    );

    const returnedState = returnSaleItems(
      saleResult.state,
      saleResult.sale.id,
      [{ productId: product.id, quantity: 1 }],
      "Customer return",
      "test-return-key",
      LOCAL_DEMO_SHOP_ID,
    );

    const returnMovement = returnedState.movements.find(
      (m) => m.referenceSaleId === saleResult.sale.id && m.type === "return"
    );
    expect(returnMovement).toBeDefined();
    expect(returnMovement?.shopId).toBe(LOCAL_DEMO_SHOP_ID);
  });

  it("inventory movement factory supports explicit shopId without breaking default behavior", () => {
    const customMovement = movement(
      "prod-1",
      "purchase",
      10,
      "Stock in",
      null,
      LOCAL_DEMO_SHOP_ID,
    );
    expect(customMovement.shopId).toBe(LOCAL_DEMO_SHOP_ID);

    const defaultMovement = movement("prod-2", "purchase", 5, "Stock in");
    expect(defaultMovement.shopId).toBeUndefined();
  });
});
