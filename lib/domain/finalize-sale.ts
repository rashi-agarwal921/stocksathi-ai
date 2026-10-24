import { computeBill } from "./billing";
import { applyStockDelta, assertCanSell, movement, nextInvoiceNumber } from "./inventory";
import { DomainError, type AppState, type BillInput, type Sale, type SaleItem } from "./types";

export type FinalizeSaleResult = {
  state: AppState;
  sale: Sale;
  items: SaleItem[];
  replayed: boolean;
};

export function finalizeSale(
  state: AppState,
  input: BillInput,
  now = new Date(),
  shopId?: string,
): FinalizeSaleResult {
  const existing = state.sales.find((sale) => sale.idempotencyKey === input.idempotencyKey);
  if (existing) {
    if (existing.status !== "finalized") {
      throw new DomainError("DUPLICATE_SALE", "A non-final sale already exists for this request");
    }
    return {
      state,
      sale: existing,
      items: state.saleItems.filter((item) => item.saleId === existing.id),
      replayed: true,
    };
  }

  const bill = computeBill(state.products, state.offers, input, now);
  for (const line of bill.lines) {
    const product = state.products.find((entry) => entry.id === line.productId);
    if (!product) throw new DomainError("PRODUCT_UNAVAILABLE", "Product is no longer available");
    assertCanSell(product, line.quantity);
  }

  const saleId = crypto.randomUUID();
  const sale: Sale = {
    id: saleId,
    shopId,
    invoiceNumber: nextInvoiceNumber(state.sales, now),
    idempotencyKey: input.idempotencyKey,
    status: "finalized",
    subtotal: bill.subtotal,
    offerDiscount: bill.offerDiscount,
    billDiscount: bill.billDiscount,
    total: bill.total,
    offerId: bill.offer?.id ?? null,
    offerNameSnapshot: bill.offer?.name ?? null,
    billDiscountType: bill.billDiscountType,
    billDiscountValue: bill.billDiscountValue,
    createdAt: now.toISOString(),
  };

  const items: SaleItem[] = bill.lines.map((line) => ({
    id: crypto.randomUUID(),
    shopId,
    saleId,
    productId: line.productId,
    productNameSnapshot: line.name,
    skuSnapshot: line.sku,
    unitPriceSnapshot: line.unitPrice,
    purchasePriceSnapshot: line.purchasePrice,
    quantity: line.quantity,
    lineDiscount: line.lineDiscount,
    lineTotal: line.lineTotal,
  }));

  let products = state.products;
  const movements = [...state.movements];
  for (const line of bill.lines) {
    products = products.map((product) =>
      product.id === line.productId
        ? applyStockDelta(product, -line.quantity, "Sale")
        : product,
    );
    movements.push(
      movement(line.productId, "sale", -line.quantity, `Sale ${sale.invoiceNumber}`, saleId, shopId),
    );
  }

  return {
    state: {
      ...state,
      products,
      sales: [sale, ...state.sales],
      saleItems: [...state.saleItems, ...items],
      movements,
    },
    sale,
    items,
    replayed: false,
  };
}

export function returnSaleItems(
  state: AppState,
  saleId: string,
  quantities: { productId: string; quantity: number }[],
  reason: string,
  idempotencyKey?: string,
  shopId?: string,
) {
  const sale = state.sales.find((entry) => entry.id === saleId);
  if (!sale || sale.status !== "finalized") {
    throw new DomainError("SALE_NOT_FOUND", "Finalized sale was not found");
  }
  if (!reason || !reason.trim()) {
    throw new DomainError("INVALID_ADJUSTMENT", "A reason is required for returns");
  }

  // Filter and validate items
  const validItems = (quantities || []).filter((q) => Number.isFinite(q.quantity) && q.quantity > 0);
  if (validItems.length === 0) {
    throw new DomainError("INVALID_QUANTITY", "At least one item must have a return quantity greater than zero");
  }

  // Check if any item has negative, zero or non-finite quantity explicitly requested
  for (const q of quantities || []) {
    if (!Number.isFinite(q.quantity) || q.quantity < 0) {
      throw new DomainError("INVALID_QUANTITY", "Return quantity must be a positive valid number");
    }
  }

  // Idempotency check if idempotencyKey provided
  if (idempotencyKey) {
    const existingMovement = state.movements.find(
      (m) => m.referenceSaleId === saleId && m.reason.includes(`[idemp:${idempotencyKey}]`)
    );
    if (existingMovement) {
      return state; // Already recorded, idempotent replay
    }
  }

  const saleItems = state.saleItems.filter((item) => item.saleId === saleId);
  let products = state.products;
  const movements = [...state.movements];

  const taggedReason = idempotencyKey ? `${reason.trim()} [idemp:${idempotencyKey}]` : reason.trim();

  const resolvedShopId = shopId ?? sale.shopId;
  for (const requested of validItems) {
    const item = saleItems.find((entry) => entry.productId === requested.productId);
    if (!item) {
      throw new DomainError("INVALID_RETURN", "Returned product was not on the original bill");
    }
    const alreadyReturned = movements
      .filter((entry) => entry.referenceSaleId === saleId && entry.type === "return" && entry.productId === requested.productId)
      .reduce((sum, entry) => sum + entry.quantityDelta, 0);
    if (alreadyReturned + requested.quantity > item.quantity) {
      const remaining = Math.max(0, item.quantity - alreadyReturned);
      throw new DomainError("INVALID_RETURN", `Cannot return more units than sold. Remaining returnable: ${remaining}`);
    }
    products = products.map((product) =>
      product.id === requested.productId
        ? applyStockDelta(product, requested.quantity, "Return")
        : product,
    );
    movements.push(
      movement(
        requested.productId,
        "return",
        requested.quantity,
        taggedReason,
        saleId,
        resolvedShopId,
      ),
    );
  }

  return { ...state, products, movements };
}
