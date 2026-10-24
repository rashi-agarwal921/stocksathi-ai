import { readFile } from "node:fs/promises";
import path from "node:path";
import type { AppState } from "../domain/types";

export type MigrationValidationResult = {
  valid: boolean;
  productsCount: number;
  salesCount: number;
  saleItemsCount: number;
  movementsCount: number;
  offersCount: number;
  errors: string[];
  warnings: string[];
};

export async function validateMigrationData(filePath?: string): Promise<MigrationValidationResult> {
  const target = filePath || path.join(process.cwd(), ".data", "stocksathi.json");
  const errors: string[] = [];
  const warnings: string[] = [];

  let state: AppState;
  try {
    const raw = await readFile(target, "utf8");
    state = JSON.parse(raw);
  } catch (err) {
    return {
      valid: false,
      productsCount: 0,
      salesCount: 0,
      saleItemsCount: 0,
      movementsCount: 0,
      offersCount: 0,
      errors: [`Could not read or parse JSON data at ${target}: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
    };
  }

  // 1. Validate Products & SKU uniqueness
  const productIds = new Set<string>();
  const skus = new Set<string>();
  for (const p of state.products || []) {
    if (!p.id) errors.push(`Product missing ID: ${p.name}`);
    if (productIds.has(p.id)) errors.push(`Duplicate product ID: ${p.id}`);
    productIds.add(p.id);

    const normSku = p.sku.trim().toUpperCase();
    if (skus.has(normSku)) errors.push(`Duplicate SKU found: ${p.sku}`);
    skus.add(normSku);

    if (p.purchasePrice < 0) errors.push(`Product ${p.sku} has negative purchase price: ${p.purchasePrice}`);
    if (p.sellingPrice < 0) errors.push(`Product ${p.sku} has negative selling price: ${p.sellingPrice}`);
    if (p.currentStock < 0) warnings.push(`Product ${p.sku} has negative current stock: ${p.currentStock}`);
  }

  // 2. Validate Sales & Invoices
  const saleIds = new Set<string>();
  const invoiceNumbers = new Set<string>();
  const idempotencyKeys = new Set<string>();
  for (const s of state.sales || []) {
    if (!s.id) errors.push(`Sale missing ID: ${s.invoiceNumber}`);
    if (saleIds.has(s.id)) errors.push(`Duplicate sale ID: ${s.id}`);
    saleIds.add(s.id);

    if (invoiceNumbers.has(s.invoiceNumber)) errors.push(`Duplicate invoice number: ${s.invoiceNumber}`);
    invoiceNumbers.add(s.invoiceNumber);

    if (idempotencyKeys.has(s.idempotencyKey)) errors.push(`Duplicate idempotency key: ${s.idempotencyKey}`);
    idempotencyKeys.add(s.idempotencyKey);
  }

  // 3. Validate Sale Items integrity
  for (const item of state.saleItems || []) {
    if (!saleIds.has(item.saleId)) {
      errors.push(`Orphan sale item ${item.id}: references non-existent sale ${item.saleId}`);
    }
    if (!productIds.has(item.productId)) {
      warnings.push(`Sale item ${item.id} references product ${item.productId} which is no longer in products list`);
    }
  }

  // 4. Validate Movements
  for (const m of state.movements || []) {
    if (!productIds.has(m.productId)) {
      warnings.push(`Movement ${m.id} references missing product ${m.productId}`);
    }
    if (m.referenceSaleId && !saleIds.has(m.referenceSaleId)) {
      warnings.push(`Movement ${m.id} references missing sale ${m.referenceSaleId}`);
    }
  }

  return {
    valid: errors.length === 0,
    productsCount: (state.products || []).length,
    salesCount: (state.sales || []).length,
    saleItemsCount: (state.saleItems || []).length,
    movementsCount: (state.movements || []).length,
    offersCount: (state.offers || []).length,
    errors,
    warnings,
  };
}
