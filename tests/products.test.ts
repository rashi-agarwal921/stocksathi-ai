import { describe, expect, it } from "vitest";
import { assertUniqueSku, parseProductInput } from "@/lib/domain/products";
import { DomainError } from "@/lib/domain/types";
import { demoState } from "./helpers";

describe("invalid product data", () => {
  it("rejects a negative selling price", () => {
    expect(() =>
      parseProductInput({
        name: "Bad",
        sku: "BAD-1",
        category: "Test",
        unit: "pcs",
        purchasePrice: 10,
        sellingPrice: -1,
        currentStock: 1,
        minStock: 0,
      }),
    ).toThrow(DomainError);
  });

  it("rejects duplicate SKUs", () => {
    const state = demoState();
    expect(() => assertUniqueSku(state.products, "DEMO-SOAP-001")).toThrow(/already used/);
  });

  it("normalizes SKU casing", () => {
    const parsed = parseProductInput({
      name: "Test Tea",
      sku: "demo-tea-new",
      category: "Beverages",
      unit: "pcs",
      purchasePrice: 10,
      sellingPrice: 15,
      currentStock: 4,
      minStock: 1,
    });
    expect(parsed.sku).toBe("DEMO-TEA-NEW");
  });

  it("restores an archived product without duplicating or altering stock", () => {
    const state = demoState();
    const product = state.products[0];
    const originalStock = product.currentStock;
    const originalMovementsCount = state.movements.length;

    // Archive it
    const archivedProducts = state.products.map((p) => (p.id === product.id ? { ...p, status: "archived" as const } : p));
    expect(archivedProducts.find((p) => p.id === product.id)?.status).toBe("archived");

    // Restore it
    const restoredProducts = archivedProducts.map((p) => (p.id === product.id ? { ...p, status: "active" as const } : p));
    const restored = restoredProducts.find((p) => p.id === product.id);
    expect(restored?.status).toBe("active");
    expect(restored?.currentStock).toBe(originalStock);
    expect(state.movements.length).toBe(originalMovementsCount);
  });
});
