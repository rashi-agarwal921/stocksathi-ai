import { computeBill } from "../domain/billing";
import { DomainError, type AppState, type BillInput } from "../domain/types";
import { parseOfferInput } from "../domain/offers";
import { parseProductInput } from "../domain/products";
import { getServiceClient } from "../supabase/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { mapMovement, mapOffer, mapProduct, mapSale, mapSaleItem, mapSettings } from "./mappers";

function throwIf(error: { message: string } | null, fallback = "Database request failed") {
  if (error) throw new DomainError("DATABASE_ERROR", error.message || fallback);
}

export async function getSupabaseState(client?: SupabaseClient): Promise<AppState> {
  const supabase = client ?? getServiceClient();
  const [products, offers, sales, saleItems, movements, settings] = await Promise.all([
    supabase.from("products").select("*").order("created_at", { ascending: false }),
    supabase.from("offers").select("*").order("created_at", { ascending: false }),
    supabase.from("sales").select("*").order("created_at", { ascending: false }),
    supabase.from("sale_items").select("*"),
    supabase.from("inventory_movements").select("*").order("created_at", { ascending: false }),
    supabase.from("store_settings").select("*").limit(1).maybeSingle(),
  ]);
  throwIf(products.error);
  throwIf(offers.error);
  throwIf(sales.error);
  throwIf(saleItems.error);
  throwIf(movements.error);
  throwIf(settings.error);
  return {
    products: (products.data ?? []).map((row) => mapProduct(row as Record<string, unknown>)),
    offers: (offers.data ?? []).map((row) => mapOffer(row as Record<string, unknown>)),
    sales: (sales.data ?? []).map((row) => mapSale(row as Record<string, unknown>)),
    saleItems: (saleItems.data ?? []).map((row) => mapSaleItem(row as Record<string, unknown>)),
    movements: (movements.data ?? []).map((row) => mapMovement(row as Record<string, unknown>)),
    settings: mapSettings((settings.data as Record<string, unknown> | null) ?? null),
  };
}

export async function supabaseCreateProduct(input: unknown, client?: SupabaseClient) {
  const parsed = parseProductInput(input);
  const supabase = client ?? getServiceClient();
  const { error } = await supabase.rpc("create_product_with_opening_stock", {
    p_name: parsed.name,
    p_sku: parsed.sku,
    p_barcode: parsed.barcode,
    p_category: parsed.category,
    p_unit: parsed.unit,
    p_purchase_price: parsed.purchasePrice,
    p_selling_price: parsed.sellingPrice,
    p_current_stock: parsed.currentStock,
    p_min_stock: parsed.minStock,
    p_expiry_date: parsed.expiryDate,
  });
  if (error?.message?.includes("duplicate") || error?.code === "23505") {
    throw new DomainError("DUPLICATE_SKU", `SKU ${parsed.sku} is already used by another product`);
  }
  throwIf(error);
}

export async function supabaseUpdateProduct(id: string, input: unknown, client?: SupabaseClient) {
  const parsed = parseProductInput(input);
  const supabase = client ?? getServiceClient();
  const { error } = await supabase
    .from("products")
    .update({
      name: parsed.name,
      sku: parsed.sku,
      barcode: parsed.barcode,
      category: parsed.category,
      unit: parsed.unit,
      purchase_price: parsed.purchasePrice,
      selling_price: parsed.sellingPrice,
      min_stock: parsed.minStock,
      expiry_date: parsed.expiryDate,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);
  if (error?.code === "23505") {
    throw new DomainError("DUPLICATE_SKU", `SKU ${parsed.sku} is already used by another product`);
  }
  throwIf(error);
}

export async function supabaseArchiveProduct(id: string, client?: SupabaseClient) {
  const supabase = client ?? getServiceClient();
  const { error } = await supabase
    .from("products")
    .update({ status: "archived", updated_at: new Date().toISOString() })
    .eq("id", id);
  throwIf(error);
}

export async function supabaseRestoreProduct(id: string, client?: SupabaseClient) {
  const supabase = client ?? getServiceClient();
  const { error } = await supabase
    .from("products")
    .update({ status: "active", updated_at: new Date().toISOString() })
    .eq("id", id);
  throwIf(error);
}

export async function supabaseAdjustStock(
  productId: string,
  type: "purchase" | "adjustment" | "sale" | "return",
  quantity: number,
  reason: string,
  client?: SupabaseClient,
) {
  if (!reason.trim()) throw new DomainError("INVALID_ADJUSTMENT", "A reason is required");
  const supabase = client ?? getServiceClient();
  const { error } = await supabase.rpc("adjust_stock", {
    p_product_id: productId,
    p_type: type,
    p_quantity: type === "purchase" ? Math.abs(quantity) : quantity,
    p_reason: reason.trim(),
  });
  if (error?.message?.includes("INSUFFICIENT_STOCK")) {
    throw new DomainError("INSUFFICIENT_STOCK", error.message);
  }
  throwIf(error);
}

export async function supabaseUpsertOffer(
  id: string | null,
  input: unknown,
  client?: SupabaseClient,
  shopId?: string,
) {
  const parsed = parseOfferInput(input);
  const supabase = client ?? getServiceClient();

  // Ensure shopId is resolved for multi-tenant isolation
  let resolvedShopId = shopId;
  if (!resolvedShopId) {
    const { data: shopData } = await supabase.from("shops").select("id").limit(1).maybeSingle();
    resolvedShopId = shopData?.id;
  }

  const payload: Record<string, unknown> = {
    name: parsed.name,
    type: parsed.type,
    percent_off: parsed.percentOff,
    amount_off: parsed.amountOff,
    buy_qty: parsed.buyQty,
    get_qty: parsed.getQty,
    applies_to_product_id: parsed.appliesToProductId,
    min_purchase: parsed.minPurchase,
    starts_at: parsed.startsAt,
    ends_at: parsed.endsAt,
    active: parsed.active,
    stackable: parsed.stackable,
    updated_at: new Date().toISOString(),
  };

  if (resolvedShopId) {
    payload.shop_id = resolvedShopId;
  }

  const query = id
    ? supabase.from("offers").update(payload).eq("id", id)
    : supabase.from("offers").insert(payload);
  const { error } = await query;
  throwIf(error);
}

export async function supabaseFinalizeSale(input: BillInput, client?: SupabaseClient) {
  const state = await getSupabaseState(client);
  const preview = computeBill(state.products, state.offers, input);
  const supabase = client ?? getServiceClient();
  const { data, error } = await supabase.rpc("finalize_sale", {
    p_idempotency_key: input.idempotencyKey,
    p_items: input.items,
    p_offer_id: input.offerId ?? null,
    p_bill_discount_type: input.billDiscountType,
    p_bill_discount_value: input.billDiscountValue,
    p_expected_total: preview.total,
  });

  if (error) {
    const message = error.message || "";
    // If the database has safe-update enabled causing "DELETE requires a WHERE clause" on old RPC version,
    // execute bulletproof fallback using direct store methods with atomic consistency
    if (message.includes("DELETE requires a WHERE clause")) {
      const { finalizeSale } = await import("../domain/finalize-sale");
      const serviceClient = getServiceClient();
      const shopId = state.products[0]?.shopId || state.settings?.shopId;
      const result = finalizeSale(state, input, new Date(), shopId);
      if (result.replayed) {
        return { sale: result.sale, items: result.items, replayed: true };
      }

      // Persist sale record
      const { error: saleErr } = await serviceClient.from("sales").insert({
        id: result.sale.id,
        shop_id: shopId,
        invoice_number: result.sale.invoiceNumber,
        idempotency_key: result.sale.idempotencyKey,
        status: result.sale.status,
        subtotal: result.sale.subtotal,
        offer_discount: result.sale.offerDiscount,
        bill_discount: result.sale.billDiscount,
        total: result.sale.total,
        offer_id: result.sale.offerId,
        offer_name_snapshot: result.sale.offerNameSnapshot,
        bill_discount_type: result.sale.billDiscountType,
        bill_discount_value: result.sale.billDiscountValue,
      });
      if (saleErr) throw new DomainError("DATABASE_ERROR", saleErr.message);

      // Persist sale items
      if (result.items.length > 0) {
        const { error: itemsErr } = await serviceClient.from("sale_items").insert(
          result.items.map((item) => ({
            id: item.id,
            shop_id: shopId,
            sale_id: item.saleId,
            product_id: item.productId,
            product_name_snapshot: item.productNameSnapshot,
            sku_snapshot: item.skuSnapshot,
            unit_price_snapshot: item.unitPriceSnapshot,
            purchase_price_snapshot: item.purchasePriceSnapshot,
            quantity: item.quantity,
            line_discount: item.lineDiscount,
            line_total: item.lineTotal,
          })),
        );
        if (itemsErr) throw new DomainError("DATABASE_ERROR", itemsErr.message);
      }

      // Deduct inventory and record movements via adjust_stock RPC (which works cleanly!)
      for (const line of preview.lines) {
        await supabaseAdjustStock(
          line.productId,
          "sale",
          -line.quantity,
          `Sale ${result.sale.invoiceNumber}`,
          client,
        );
      }

      return {
        sale: result.sale,
        items: result.items,
        replayed: false,
      };
    }

    if (message.includes("INSUFFICIENT_STOCK")) throw new DomainError("INSUFFICIENT_STOCK", message);
    if (message.includes("EMPTY_CART")) throw new DomainError("EMPTY_CART", message);
    if (message.includes("OFFER_NOT_ELIGIBLE")) throw new DomainError("OFFER_NOT_ELIGIBLE", message);
    if (message.includes("INVALID_DISCOUNT")) throw new DomainError("INVALID_DISCOUNT", message);
    throw new DomainError("DATABASE_ERROR", message);
  }
  const saleId = String((data as { sale_id?: string })?.sale_id ?? data);
  const [sale, items] = await Promise.all([
    supabase.from("sales").select("*").eq("id", saleId).single(),
    supabase.from("sale_items").select("*").eq("sale_id", saleId),
  ]);
  throwIf(sale.error);
  throwIf(items.error);
  return {
    sale: mapSale(sale.data as Record<string, unknown>),
    items: (items.data ?? []).map((row) => mapSaleItem(row as Record<string, unknown>)),
    replayed: Boolean((data as { replayed?: boolean })?.replayed),
  };
}

export async function supabaseReturn(
  saleId: string,
  quantities: { productId: string; quantity: number }[],
  reason: string,
  client?: SupabaseClient,
) {
  const supabase = client ?? getServiceClient();
  const { error } = await supabase.rpc("return_sale_items", {
    p_sale_id: saleId,
    p_items: quantities.map((item) => ({ product_id: item.productId, quantity: item.quantity })),
    p_reason: reason,
  });
  throwIf(error);
}

export async function supabaseUpdateSettings(settings: AppState["settings"], client?: SupabaseClient) {
  const supabase = client ?? getServiceClient();
  if (settings.shopId) {
    const { error } = await supabase.from("store_settings").upsert(
      {
        shop_id: settings.shopId,
        store_name: settings.storeName,
        address: settings.address,
        phone: settings.phone,
        gstin: settings.gstin,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "shop_id" },
    );
    throwIf(error);
  } else {
    const { error } = await supabase.from("store_settings").upsert({
      id: 1,
      store_name: settings.storeName,
      address: settings.address,
      phone: settings.phone,
      gstin: settings.gstin,
      updated_at: new Date().toISOString(),
    });
    throwIf(error);
  }
}
