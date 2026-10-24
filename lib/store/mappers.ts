import type { InventoryMovement, Offer, Product, Sale, SaleItem, StoreSettings } from "../domain/types";

export function mapProduct(row: Record<string, unknown>): Product {
  return {
    id: String(row.id),
    shopId: (row.shop_id as string | undefined) ?? undefined,
    name: String(row.name),
    sku: String(row.sku),
    barcode: (row.barcode as string | null) ?? null,
    category: String(row.category),
    unit: row.unit as Product["unit"],
    purchasePrice: Number(row.purchase_price),
    sellingPrice: Number(row.selling_price),
    currentStock: Number(row.current_stock),
    minStock: Number(row.min_stock),
    expiryDate: (row.expiry_date as string | null) ?? null,
    status: row.status as Product["status"],
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapOffer(row: Record<string, unknown>): Offer {
  return {
    id: String(row.id),
    shopId: (row.shop_id as string | undefined) ?? undefined,
    name: String(row.name),
    type: row.type as Offer["type"],
    percentOff: row.percent_off === null ? null : Number(row.percent_off),
    amountOff: row.amount_off === null ? null : Number(row.amount_off),
    buyQty: row.buy_qty === null ? null : Number(row.buy_qty),
    getQty: row.get_qty === null ? null : Number(row.get_qty),
    appliesToProductId: (row.applies_to_product_id as string | null) ?? null,
    minPurchase: row.min_purchase === null ? null : Number(row.min_purchase),
    startsAt: String(row.starts_at),
    endsAt: String(row.ends_at),
    active: Boolean(row.active),
    stackable: Boolean(row.stackable),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapSale(row: Record<string, unknown>): Sale {
  return {
    id: String(row.id),
    shopId: (row.shop_id as string | undefined) ?? undefined,
    invoiceNumber: String(row.invoice_number),
    idempotencyKey: String(row.idempotency_key),
    status: row.status as Sale["status"],
    subtotal: Number(row.subtotal),
    offerDiscount: Number(row.offer_discount),
    billDiscount: Number(row.bill_discount),
    total: Number(row.total),
    offerId: (row.offer_id as string | null) ?? null,
    offerNameSnapshot: (row.offer_name_snapshot as string | null) ?? null,
    billDiscountType: row.bill_discount_type as Sale["billDiscountType"],
    billDiscountValue: Number(row.bill_discount_value),
    createdAt: String(row.created_at),
  };
}

export function mapSaleItem(row: Record<string, unknown>): SaleItem {
  return {
    id: String(row.id),
    shopId: (row.shop_id as string | undefined) ?? undefined,
    saleId: String(row.sale_id),
    productId: String(row.product_id),
    productNameSnapshot: String(row.product_name_snapshot),
    skuSnapshot: String(row.sku_snapshot),
    unitPriceSnapshot: Number(row.unit_price_snapshot),
    purchasePriceSnapshot: Number(row.purchase_price_snapshot),
    quantity: Number(row.quantity),
    lineDiscount: Number(row.line_discount),
    lineTotal: Number(row.line_total),
  };
}

export function mapMovement(row: Record<string, unknown>): InventoryMovement {
  return {
    id: String(row.id),
    shopId: (row.shop_id as string | undefined) ?? undefined,
    productId: String(row.product_id),
    type: row.type as InventoryMovement["type"],
    quantityDelta: Number(row.quantity_delta),
    reason: String(row.reason),
    referenceSaleId: (row.reference_sale_id as string | null) ?? null,
    createdAt: String(row.created_at),
  };
}

export function mapSettings(row: Record<string, unknown> | null): StoreSettings {
  return {
    shopId: (row?.shop_id as string | undefined) ?? undefined,
    storeName: String(row?.store_name ?? "StockSathi Store"),
    address: String(row?.address ?? ""),
    phone: String(row?.phone ?? ""),
    gstin: String(row?.gstin ?? ""),
  };
}
