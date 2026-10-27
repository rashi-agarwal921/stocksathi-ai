import { emptyState } from "./store/seed";
import { dashboardSummary, salesReport, assistantFacts } from "./domain/summaries";
import { computeBill, eligibleOffers } from "./domain/billing";
import { finalizeSale, returnSaleItems } from "./domain/finalize-sale";
import { applyStockDelta, movement } from "./domain/inventory";
import { parseProductInput, assertUniqueSku } from "./domain/products";
import { parseOfferInput } from "./domain/offers";
import { DomainError, type AppState, type BillInput, type Product } from "./domain/types";

export const GUEST_COOKIE_NAME = "stocksathi_guest_mode";

class GuestStore {
  private state: AppState;
  private isGuestActive = false;

  constructor() {
    this.state = emptyState();
  }

  public init() {
    this.state = emptyState();
    this.isGuestActive = true;
  }

  public reset() {
    this.state = emptyState();
    this.isGuestActive = false;
  }

  public isGuest(): boolean {
    if (typeof window === "undefined") return false;
    return this.isGuestActive || document.cookie.includes(`${GUEST_COOKIE_NAME}=1`);
  }

  public setGuestActive(active: boolean) {
    this.isGuestActive = active;
    if (typeof window !== "undefined") {
      if (active) {
        document.cookie = `${GUEST_COOKIE_NAME}=1; path=/; SameSite=Lax`;
      } else {
        document.cookie = `${GUEST_COOKIE_NAME}=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT; SameSite=Lax`;
      }
    }
  }

  // Dashboard
  public getDashboard() {
    return dashboardSummary(this.state);
  }

  // Products
  public getProducts(query = "", status = "active", category?: string) {
    let list = this.state.products;
    if (status !== "all") list = list.filter((p) => p.status === status);
    if (category && category !== "all") list = list.filter((p) => p.category === category);
    if (query) {
      const q = query.toLowerCase();
      list = list.filter((p) =>
        [p.name, p.sku, p.barcode ?? "", p.category].join(" ").toLowerCase().includes(q)
      );
    }
    return { products: list };
  }

  public createProduct(raw: unknown) {
    const parsed = parseProductInput(raw);
    assertUniqueSku(this.state.products, parsed.sku);
    const now = new Date().toISOString();
    const product: Product = {
      ...parsed,
      id: crypto.randomUUID(),
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const movements = [...this.state.movements];
    if (parsed.currentStock > 0) {
      movements.unshift(
        movement(product.id, "purchase", parsed.currentStock, "Opening stock recorded with product creation")
      );
    }
    this.state = {
      ...this.state,
      products: [product, ...this.state.products],
      movements,
    };
    return { products: this.state.products };
  }

  public updateProduct(id: string, raw: unknown) {
    const existing = this.state.products.find((p) => p.id === id);
    if (!existing) throw new DomainError("PRODUCT_NOT_FOUND", "Product not found");
    const parsed = parseProductInput(raw);
    assertUniqueSku(this.state.products, parsed.sku, id);
    const updated: Product = {
      ...existing,
      ...parsed,
      updatedAt: new Date().toISOString(),
    };
    this.state = {
      ...this.state,
      products: this.state.products.map((p) => (p.id === id ? updated : p)),
    };
    return { product: updated };
  }

  public archiveProduct(id: string) {
    const existing = this.state.products.find((p) => p.id === id);
    if (!existing) throw new DomainError("PRODUCT_NOT_FOUND", "Product not found");
    this.state = {
      ...this.state,
      products: this.state.products.map((p) => (p.id === id ? { ...p, status: "archived" as const } : p)),
    };
    return { product: this.state.products.find((p) => p.id === id)! };
  }

  public restoreProduct(id: string) {
    const existing = this.state.products.find((p) => p.id === id);
    if (!existing) throw new DomainError("PRODUCT_NOT_FOUND", "Product not found");
    assertUniqueSku(this.state.products, existing.sku, id);
    this.state = {
      ...this.state,
      products: this.state.products.map((p) => (p.id === id ? { ...p, status: "active" as const } : p)),
    };
    return { product: this.state.products.find((p) => p.id === id)! };
  }

  // Inventory
  public getInventory() {
    return {
      products: this.state.products,
      movements: this.state.movements,
    };
  }

  public adjustStock(productId: string, type: "purchase" | "adjustment", quantity: number, reason: string) {
    const product = this.state.products.find((p) => p.id === productId);
    if (!product) throw new DomainError("PRODUCT_NOT_FOUND", "Product not found");
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new DomainError("INVALID_QUANTITY", "Quantity must be greater than zero");
    }
    if (type === "adjustment" && (!reason || !reason.trim())) {
      throw new DomainError("INVALID_ADJUSTMENT", "Reason is required for manual stock adjustments");
    }
    const delta = type === "purchase" ? quantity : -quantity;
    const updated = applyStockDelta(product, delta, "Manual inventory update");
    const mov = movement(productId, type, delta, reason);
    this.state = {
      ...this.state,
      products: this.state.products.map((p) => (p.id === productId ? updated : p)),
      movements: [mov, ...this.state.movements],
    };
    return { product: updated, movement: mov };
  }

  public reverseMovement(movementId: string, reason: string) {
    const original = this.state.movements.find((m) => m.id === movementId);
    if (!original) throw new DomainError("NOT_FOUND", "Inventory movement not found");
    if (original.type === "sale") throw new DomainError("FORBIDDEN", "Sale movements cannot be reversed directly");
    if (!reason || !reason.trim()) throw new DomainError("INVALID_ADJUSTMENT", "Reason is required for movement reversal");
    const product = this.state.products.find((p) => p.id === original.productId);
    if (!product) throw new DomainError("PRODUCT_NOT_FOUND", "Product not found");
    const delta = -original.quantityDelta;
    const updated = applyStockDelta(product, delta, "Reversal");
    const revMov = movement(original.productId, "adjustment", delta, `Reversal of movement ${movementId}: ${reason.trim()}`);
    this.state = {
      ...this.state,
      products: this.state.products.map((p) => (p.id === product.id ? updated : p)),
      movements: [revMov, ...this.state.movements],
    };
    return { product: updated, movement: revMov };
  }

  // POS & Billing
  public previewSale(input: Omit<BillInput, "idempotencyKey">) {
    const computed = computeBill(this.state.products, this.state.offers, input);
    return {
      subtotal: computed.subtotal,
      offerDiscount: computed.offerDiscount,
      billDiscount: computed.billDiscount,
      total: computed.total,
      eligibleOffers: eligibleOffers(this.state.offers, this.state.products, input.items),
      offerNotice: computed.offerNotice,
      lines: computed.lines.map((l) => ({
        productId: l.productId,
        lineTotal: l.lineTotal,
        lineDiscount: l.lineDiscount,
        unitPrice: l.unitPrice,
      })),
    };
  }

  public finalizeSale(input: BillInput) {
    const result = finalizeSale(this.state, input);
    this.state = result.state;
    return {
      sale: result.sale,
      items: result.items,
      replayed: result.replayed,
    };
  }

  // Offers
  public getOffers() {
    return {
      offers: this.state.offers,
      products: this.state.products,
    };
  }

  public upsertOffer(raw: unknown) {
    const parsed = parseOfferInput(raw);
    const now = new Date().toISOString();
    const existingIndex = this.state.offers.findIndex((o) => o.id === (raw as { id?: string })?.id);
    if (existingIndex >= 0) {
      const updated = {
        ...this.state.offers[existingIndex],
        ...parsed,
        updatedAt: now,
      };
      const offers = [...this.state.offers];
      offers[existingIndex] = updated;
      this.state = { ...this.state, offers };
      return { offer: updated };
    }
    const newOffer = {
      ...parsed,
      id: crypto.randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.state = {
      ...this.state,
      offers: [newOffer, ...this.state.offers],
    };
    return { offer: newOffer };
  }

  public toggleOffer(id: string, active: boolean) {
    this.state = {
      ...this.state,
      offers: this.state.offers.map((o) => (o.id === id ? { ...o, active, updatedAt: new Date().toISOString() } : o)),
    };
    return { offer: this.state.offers.find((o) => o.id === id) };
  }

  // Sales
  public getSales(from?: string, to?: string) {
    const summary = salesReport(this.state, from, to);
    let sales = this.state.sales.filter((s) => s.status === "finalized");
    if (from) sales = sales.filter((s) => s.createdAt.slice(0, 10) >= from);
    if (to) sales = sales.filter((s) => s.createdAt.slice(0, 10) <= to);
    return {
      ...summary,
      sales,
      items: this.state.saleItems,
    };
  }

  public getSaleById(id: string) {
    const sale = this.state.sales.find((s) => s.id === id);
    if (!sale) throw new DomainError("SALE_NOT_FOUND", "Sale not found");
    const items = this.state.saleItems.filter((i) => i.saleId === id);
    return {
      sale,
      items,
      settings: this.state.settings,
    };
  }

  public returnSale(saleId: string, quantities: { productId: string; quantity: number }[], reason: string, idempotencyKey?: string) {
    this.state = returnSaleItems(this.state, saleId, quantities, reason, idempotencyKey);
    return { ok: true };
  }

  // Settings
  public getSettings() {
    return {
      settings: this.state.settings,
      persistence: "guest_session (temporary)",
      aiConfigured: true,
    };
  }

  public updateSettings(input: Partial<AppState["settings"]>) {
    this.state = {
      ...this.state,
      settings: { ...this.state.settings, ...input },
    };
    return { settings: this.state.settings };
  }

  // AI Assistant facts for guest
  public answerAssistant(question: string) {
    const trimmed = question.trim().toLowerCase();
    if (!trimmed) {
      return {
        answer: "Ask a question about stock, sales, expiry, or promotions.",
        configured: true,
        usedModel: false,
        provider: "database_facts",
      };
    }
    const facts = assistantFacts(this.state);
    const lines: string[] = [];

    if (trimmed.includes("low") || trimmed.includes("reorder") || trimmed.includes("replenish") || trimmed.includes("stock")) {
      if (!facts.lowStock.length) {
        lines.push("No products are currently at or below their minimum stock level in Guest Demo store.");
      } else {
        lines.push("Low-stock products that should be replenished (Guest Demo):");
        for (const product of facts.lowStock) {
          lines.push(`- ${product.name} (${product.sku}): ${product.stock} ${product.unit} on hand, minimum ${product.minStock}.`);
        }
      }
    }

    if (trimmed.includes("sold") || trimmed.includes("best") || trimmed.includes("week")) {
      if (!facts.bestSellersThisWeek.length) {
        lines.push("There is not enough sales data this week in Guest Demo to rank best-selling products.");
      } else {
        lines.push("Best-selling products in the last 7 days (Guest Demo):");
        for (const item of facts.bestSellersThisWeek) {
          lines.push(`- ${item.name}: ${item.quantity} units, ₹${item.revenue.toFixed(2)} net line totals.`);
        }
      }
    }

    if (trimmed.includes("expir")) {
      if (!facts.approachingExpiry.length) {
        lines.push("No tracked products expire within the next 7 days in Guest Demo store.");
      } else {
        lines.push("Products approaching expiry (next 7 days):");
        for (const product of facts.approachingExpiry) {
          lines.push(`- ${product.name} (${product.sku}), expiry ${product.expiryDate}, stock ${product.stock} ${product.unit}.`);
        }
      }
    }

    if (trimmed.includes("promo") || trimmed.includes("offer") || trimmed.includes("slow") || trimmed.includes("discount")) {
      if (!facts.slowMovers.length) {
        lines.push("There is not enough data to identify slow-moving products this week in Guest Demo.");
      } else {
        lines.push("Slow-moving products with remaining stock (Guest Demo suggestions):");
        for (const product of facts.slowMovers) {
          lines.push(`- Consider a limited offer on ${product.name} (${product.sku}) at ₹${product.sellingPrice.toFixed(2)}, stock ${product.stock}.`);
        }
      }
    }

    if (!lines.length) {
      lines.push("Guest Demo Assistant can answer from sample store facts about low stock, weekly best sellers, expiry dates, reorder needs, and slow-moving promotion ideas.");
      if (facts.lowStock.length) {
        lines.push(`Currently ${facts.lowStock.length} product(s) are low in stock in this demo.`);
      }
    }

    return {
      answer: lines.join("\n"),
      configured: true,
      usedModel: false,
      provider: "database_facts",
    };
  }
}

export const guestStore = new GuestStore();
