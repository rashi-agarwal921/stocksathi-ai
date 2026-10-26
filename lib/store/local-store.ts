import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { applyStockDelta, movement } from "../domain/inventory";
import { DomainError, type AppState, type BillInput, type Product } from "../domain/types";
import { parseOfferInput } from "../domain/offers";
import { assertUniqueSku, parseProductInput } from "../domain/products";
import { finalizeSale, returnSaleItems } from "../domain/finalize-sale";
import { emptyState, LOCAL_DEMO_SHOP_ID } from "./seed";

const dataDir = path.join(process.cwd(), ".data");
const dataFile = path.join(dataDir, "stocksathi.json");

let queue: Promise<unknown> = Promise.resolve();

function withLock<T>(fn: () => Promise<T>) {
  const run = queue.then(fn, fn);
  queue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function assertLocalAllowed() {
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    throw new DomainError(
      "PRODUCTION_PERSISTENCE_REQUIRED",
      "Local JSON file persistence is disabled in production. Please configure NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY (or SUPABASE_SERVICE_ROLE_KEY).",
    );
  }
}

async function loadState(): Promise<AppState> {
  assertLocalAllowed();
  try {
    const raw = await readFile(dataFile, "utf8");
    return JSON.parse(raw) as AppState;
  } catch {
    const seeded = emptyState();
    await persist(seeded);
    return seeded;
  }
}

async function persist(state: AppState) {
  assertLocalAllowed();
  await mkdir(dataDir, { recursive: true });
  const temp = `${dataFile}.${process.pid}.tmp`;
  await writeFile(temp, JSON.stringify(state, null, 2), "utf8");
  await rename(temp, dataFile);
}

export async function getLocalState() {
  return withLock(loadState);
}

export async function updateLocalState(mutator: (state: AppState) => AppState) {
  return withLock(async () => {
    const current = await loadState();
    const next = mutator(current);
    await persist(next);
    return next;
  });
}

export async function localCreateProduct(input: unknown) {
  return updateLocalState((state) => {
    const parsed = parseProductInput(input);
    assertUniqueSku(state.products, parsed.sku);
    const now = new Date().toISOString();
    const product: Product = {
      id: crypto.randomUUID(),
      shopId: LOCAL_DEMO_SHOP_ID,
      ...parsed,
      status: "active",
      createdAt: now,
      updatedAt: now,
    };
    const movements = [...state.movements];
    if (product.currentStock > 0) {
      movements.push(movement(product.id, "purchase", product.currentStock, "Opening stock", null, LOCAL_DEMO_SHOP_ID));
    }
    return { ...state, products: [product, ...state.products], movements };
  });
}

export async function localUpdateProduct(id: string, input: unknown) {
  return updateLocalState((state) => {
    const existing = state.products.find((product) => product.id === id);
    if (!existing) throw new DomainError("PRODUCT_NOT_FOUND", "Product was not found");
    const parsed = parseProductInput({ ...existing, ...(input as object), currentStock: existing.currentStock });
    assertUniqueSku(state.products, parsed.sku, id);
    const shopId = existing.shopId ?? LOCAL_DEMO_SHOP_ID;
    return {
      ...state,
      products: state.products.map((product) =>
        product.id === id ? { ...product, ...parsed, shopId, currentStock: existing.currentStock, updatedAt: new Date().toISOString() } : product,
      ),
    };
  });
}

export async function localArchiveProduct(id: string) {
  return updateLocalState((state) => {
    if (!state.products.some((product) => product.id === id)) {
      throw new DomainError("PRODUCT_NOT_FOUND", "Product was not found");
    }
    return {
      ...state,
      products: state.products.map((product) =>
        product.id === id ? { ...product, status: "archived", updatedAt: new Date().toISOString() } : product,
      ),
    };
  });
}

export async function localRestoreProduct(id: string) {
  return updateLocalState((state) => {
    const existing = state.products.find((product) => product.id === id);
    if (!existing) {
      throw new DomainError("PRODUCT_NOT_FOUND", "Product was not found");
    }
    // Verify no active product already uses this SKU if someone created another one
    assertUniqueSku(state.products.filter((p) => p.id !== id && p.status === "active"), existing.sku);
    return {
      ...state,
      products: state.products.map((product) =>
        product.id === id ? { ...product, status: "active", updatedAt: new Date().toISOString() } : product,
      ),
    };
  });
}

export async function localAdjustStock(productId: string, type: "purchase" | "adjustment", quantity: number, reason: string) {
  return updateLocalState((state) => {
    if (!reason.trim()) throw new DomainError("INVALID_ADJUSTMENT", "A reason is required");
    if (!Number.isFinite(quantity) || quantity === 0) {
      throw new DomainError("INVALID_QUANTITY", "Quantity cannot be zero");
    }
    const product = state.products.find((entry) => entry.id === productId);
    if (!product) throw new DomainError("PRODUCT_NOT_FOUND", "Product was not found");
    const delta = type === "purchase" ? Math.abs(quantity) : quantity;
    const shopId = product.shopId ?? LOCAL_DEMO_SHOP_ID;
    return {
      ...state,
      products: state.products.map((entry) =>
        entry.id === productId ? applyStockDelta(entry, delta, type) : entry,
      ),
      movements: [...state.movements, movement(productId, type, delta, reason.trim(), null, shopId)],
    };
  });
}

export async function localReverseMovement(movementId: string, reason: string) {
  return updateLocalState((state) => {
    if (!reason.trim()) throw new DomainError("INVALID_ADJUSTMENT", "A reason is required for reversing a movement");
    const target = state.movements.find((m) => m.id === movementId);
    if (!target) throw new DomainError("MOVEMENT_NOT_FOUND", "Stock movement was not found");
    if (target.type === "sale") {
      throw new DomainError("PROTECTED_MOVEMENT", "Sales movements cannot be manually reversed. Use the Sales History Return workflow instead.");
    }
    // Prevent duplicate reversal of the same movement
    const alreadyReversed = state.movements.some(
      (m) => m.reason.startsWith(`[Reversal of ${movementId}]`)
    );
    if (alreadyReversed) {
      throw new DomainError("DUPLICATE_REVERSAL", "This movement has already been reversed");
    }

    const product = state.products.find((p) => p.id === target.productId);
    if (!product) throw new DomainError("PRODUCT_NOT_FOUND", "Product no longer exists");

    const reverseDelta = -target.quantityDelta;
    // Check if reversal would cause negative stock
    if (product.currentStock + reverseDelta < 0) {
      throw new DomainError("INSUFFICIENT_STOCK", `Reversing this movement would result in negative stock (${product.currentStock + reverseDelta})`);
    }

    const reversalReason = `[Reversal of ${movementId}] ${reason.trim()}`;
    const shopId = target.shopId ?? product.shopId ?? LOCAL_DEMO_SHOP_ID;
    const correctiveMovement = movement(
      target.productId,
      "adjustment",
      reverseDelta,
      reversalReason,
      target.referenceSaleId,
      shopId,
    );

    return {
      ...state,
      products: state.products.map((p) =>
        p.id === target.productId ? applyStockDelta(p, reverseDelta, "Adjustment Reversal") : p
      ),
      movements: [correctiveMovement, ...state.movements],
    };
  });
}

export async function localUpsertOffer(id: string | null, input: unknown) {
  return updateLocalState((state) => {
    const parsed = parseOfferInput(input);
    const now = new Date().toISOString();
    if (id) {
      const existing = state.offers.find((offer) => offer.id === id);
      if (!existing) {
        throw new DomainError("OFFER_NOT_FOUND", "Offer was not found");
      }
      const shopId = existing.shopId ?? LOCAL_DEMO_SHOP_ID;
      return {
        ...state,
        offers: state.offers.map((offer) => (offer.id === id ? { ...offer, ...parsed, shopId, updatedAt: now } : offer)),
      };
    }
    return {
      ...state,
      offers: [
        {
          id: crypto.randomUUID(),
          shopId: LOCAL_DEMO_SHOP_ID,
          ...parsed,
          createdAt: now,
          updatedAt: now,
        },
        ...state.offers,
      ],
    };
  });
}

export async function localFinalizeSale(input: BillInput) {
  return withLock(async () => {
    const current = await loadState();
    const result = finalizeSale(current, input, new Date(), LOCAL_DEMO_SHOP_ID);
    if (!result.replayed) await persist(result.state);
    return result;
  });
}

export async function localReturn(saleId: string, quantities: { productId: string; quantity: number }[], reason: string, idempotencyKey?: string) {
  return updateLocalState((state) => returnSaleItems(state, saleId, quantities, reason, idempotencyKey, LOCAL_DEMO_SHOP_ID));
}

export async function localUpdateSettings(settings: AppState["settings"]) {
  return updateLocalState((state) => ({
    ...state,
    settings: {
      ...settings,
      shopId: settings.shopId ?? state.settings?.shopId ?? LOCAL_DEMO_SHOP_ID,
    },
  }));
}

export async function resetLocalDemoData() {
  return withLock(async () => {
    const seeded = emptyState();
    await persist(seeded);
    return seeded;
  });
}
