import { describe, expect, it } from "vitest";
import { finalizeSale } from "@/lib/domain/finalize-sale";
import { parseProductInput } from "@/lib/domain/products";
import { assertUniqueSku } from "@/lib/domain/products";
import type { Product } from "@/lib/domain/types";
import { demoState } from "./helpers";

describe("end-to-end sale flow", () => {
  it("creates a product, finalizes a bill, and updates stock", () => {
    const state = demoState();
    const parsed = parseProductInput({
      name: "Demo Test Turmeric 100g",
      sku: "DEMO-TURMERIC-001",
      category: "Spices",
      unit: "pcs",
      purchasePrice: 40,
      sellingPrice: 55,
      currentStock: 10,
      minStock: 2,
    });
    assertUniqueSku(state.products, parsed.sku);
    const now = new Date().toISOString();
    const product: Product = {
      id: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      ...parsed,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    state.products.unshift(product);

    const result = finalizeSale(state, {
      items: [{ productId: product.id, quantity: 3 }],
      billDiscountType: "none",
      billDiscountValue: 0,
      idempotencyKey: "e2e-sale",
    });

    expect(result.sale.invoiceNumber).toMatch(/^SS-\d{8}-\d{4}$/);
    expect(result.sale.total).toBe(165);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.unitPriceSnapshot).toBe(55);
    expect(result.state.products.find((entry) => entry.id === product.id)?.currentStock).toBe(7);
    expect(result.state.sales[0]?.id).toBe(result.sale.id);
  });

  it("preserves historical sale item snapshots and store details for invoice printing", () => {
    const state = demoState();
    const product = parseProductInput({
      name: "Organic Mustard Oil 1L",
      sku: "OIL-001",
      category: "Oils",
      unit: "l",
      purchasePrice: 130,
      sellingPrice: 175,
      currentStock: 20,
      minStock: 4,
    });
    const now = new Date().toISOString();
    const productId = crypto.randomUUID();
    state.products.push({
      id: productId,
      ...product,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const finalized = finalizeSale(state, {
      items: [{ productId, quantity: 2 }],
      billDiscountType: "percent",
      billDiscountValue: 10,
      idempotencyKey: "print-invoice-test",
    });

    const sale = finalized.sale;
    const items = finalized.items;

    // Simulate product price changing in the store in the future
    const productInStore = finalized.state.products.find((p) => p.id === productId)!;
    productInStore.sellingPrice = 250;
    productInStore.name = "Renamed Future Oil 1L";

    // Invoice print details must use the historical snapshots, not the modified store product
    expect(items).toHaveLength(1);
    expect(items[0]?.productNameSnapshot).toBe("Organic Mustard Oil 1L");
    expect(items[0]?.skuSnapshot).toBe("OIL-001");
    expect(items[0]?.unitPriceSnapshot).toBe(175);
    expect(items[0]?.lineTotal).toBe(350);
    expect(sale.subtotal).toBe(350);
    expect(sale.billDiscount).toBe(35);
    expect(sale.total).toBe(315);
  });

  it("guarantees migration SQL statements avoid unconditional DELETE without WHERE clauses", async () => {
    const fs = await import("fs");
    const m1 = fs.readFileSync("supabase/migrations/0001_init.sql", "utf-8");
    const m2 = fs.readFileSync("supabase/migrations/0002_shop_tenancy.sql", "utf-8");

    // Must not contain bare "delete from <table>;" without WHERE
    const bareDeleteRegex = /delete\s+from\s+[a-zA-Z0-9_]+\s*;/i;
    expect(bareDeleteRegex.test(m1)).toBe(false);
    expect(bareDeleteRegex.test(m2)).toBe(false);
  });
});
