import { emptyState } from "@/lib/store/seed";
import type { AppState, Product } from "@/lib/domain/types";

export function demoState(): AppState {
  return structuredClone(emptyState());
}

export function productBySku(state: AppState, sku: string): Product {
  const product = state.products.find((entry) => entry.sku === sku);
  if (!product) throw new Error(`Missing ${sku}`);
  return product;
}
