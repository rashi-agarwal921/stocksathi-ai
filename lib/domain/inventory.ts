import { DomainError, type AppState, type InventoryMovement, type Product } from "./types";

export function applyStockDelta(product: Product, delta: number, label: string) {
  const next = product.currentStock + delta;
  if (next < 0) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      `${label}: ${product.name} has only ${product.currentStock} ${product.unit} available`,
    );
  }
  return { ...product, currentStock: next, updatedAt: new Date().toISOString() };
}

export function assertCanSell(product: Product, quantity: number) {
  if (quantity <= 0) {
    throw new DomainError("INVALID_QUANTITY", `Quantity for ${product.name} must be greater than zero`);
  }
  if (product.currentStock < quantity) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      `${product.name} has only ${product.currentStock} ${product.unit} in stock`,
    );
  }
}

export function nextInvoiceNumber(sales: AppState["sales"], now = new Date()) {
  const stamp = now.toISOString().slice(0, 10).replaceAll("-", "");
  const prefix = `SS-${stamp}-`;
  const sequence = sales
    .map((sale) => sale.invoiceNumber)
    .filter((invoice) => invoice.startsWith(prefix))
    .map((invoice) => Number(invoice.slice(prefix.length)))
    .filter((value) => Number.isFinite(value));
  const next = (sequence.length ? Math.max(...sequence) : 0) + 1;
  return `${prefix}${String(next).padStart(4, "0")}`;
}

export function movement(
  productId: string,
  type: InventoryMovement["type"],
  quantityDelta: number,
  reason: string,
  referenceSaleId: string | null = null,
  shopId?: string,
): InventoryMovement {
  return {
    id: crypto.randomUUID(),
    shopId,
    productId,
    type,
    quantityDelta,
    reason,
    referenceSaleId,
    createdAt: new Date().toISOString(),
  };
}
