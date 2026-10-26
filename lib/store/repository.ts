import { computeBill, eligibleOffers } from "../domain/billing";
import { dashboardSummary, salesReport, assistantFacts } from "../domain/summaries";
import { DomainError, type AppState, type BillInput } from "../domain/types";
import { isSupabaseConfigured } from "../supabase/server";
import {
  getLocalState,
  localAdjustStock,
  localArchiveProduct,
  localCreateProduct,
  localFinalizeSale,
  localRestoreProduct,
  localReturn,
  localReverseMovement,
  localUpdateProduct,
  localUpdateSettings,
  localUpsertOffer,
  resetLocalDemoData,
} from "./local-store";
import {
  getSupabaseState,
  supabaseAdjustStock,
  supabaseArchiveProduct,
  supabaseCreateProduct,
  supabaseFinalizeSale,
  supabaseRestoreProduct,
  supabaseReturn,
  supabaseUpdateProduct,
  supabaseUpdateSettings,
  supabaseUpsertOffer,
} from "./supabase-store";

import type { SupabaseClient } from "@supabase/supabase-js";

export function persistenceMode(): "supabase" | "local" {
  if (isSupabaseConfigured()) {
    return "supabase";
  }
  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    throw new DomainError(
      "PRODUCTION_PERSISTENCE_REQUIRED",
      "Supabase credentials (NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY / SUPABASE_SERVICE_ROLE_KEY) are required in production.",
    );
  }
  return "local";
}

export async function getState(client?: SupabaseClient): Promise<AppState> {
  return persistenceMode() === "supabase" ? getSupabaseState(client) : getLocalState();
}

export async function createProduct(input: unknown, client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseCreateProduct(input, client);
  return localCreateProduct(input);
}

export async function updateProduct(id: string, input: unknown, client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseUpdateProduct(id, input, client);
  return localUpdateProduct(id, input);
}

export async function archiveProduct(id: string, client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseArchiveProduct(id, client);
  return localArchiveProduct(id);
}

export async function restoreProduct(id: string, client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseRestoreProduct(id, client);
  return localRestoreProduct(id);
}

export async function adjustStock(
  productId: string,
  type: "purchase" | "adjustment",
  quantity: number,
  reason: string,
  client?: SupabaseClient,
) {
  if (persistenceMode() === "supabase") return supabaseAdjustStock(productId, type, quantity, reason, client);
  return localAdjustStock(productId, type, quantity, reason);
}

export async function reverseMovement(movementId: string, reason: string) {
  if (persistenceMode() === "supabase") {
    throw new DomainError("NOT_SUPPORTED", "Reversal is currently available in local development store");
  }
  return localReverseMovement(movementId, reason);
}

export async function upsertOffer(
  id: string | null,
  input: unknown,
  client?: SupabaseClient,
  shopId?: string,
) {
  if (persistenceMode() === "supabase") return supabaseUpsertOffer(id, input, client, shopId);
  return localUpsertOffer(id, input);
}

export async function previewBill(input: Omit<BillInput, "idempotencyKey">, client?: SupabaseClient) {
  const state = await getState(client);
  const bill = computeBill(state.products, state.offers, input);
  return {
    ...bill,
    eligibleOffers: eligibleOffers(state.offers, state.products, input.items),
  };
}

export async function completeSale(input: BillInput, client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseFinalizeSale(input, client);
  const result = await localFinalizeSale(input);
  return { sale: result.sale, items: result.items, replayed: result.replayed };
}

export async function returnItems(
  saleId: string,
  quantities: { productId: string; quantity: number }[],
  reason: string,
  idempotencyKey?: string,
  client?: SupabaseClient,
) {
  if (persistenceMode() === "supabase") return supabaseReturn(saleId, quantities, reason, client);
  return localReturn(saleId, quantities, reason, idempotencyKey);
}

export async function saveSettings(settings: AppState["settings"], client?: SupabaseClient) {
  if (persistenceMode() === "supabase") return supabaseUpdateSettings(settings, client);
  return localUpdateSettings(settings);
}

export async function getDashboard(client?: SupabaseClient) {
  const state = await getState(client);
  return dashboardSummary(state);
}

export async function getSalesSummary(from?: string, to?: string, client?: SupabaseClient) {
  const state = await getState(client);
  return { ...salesReport(state, from, to), sales: state.sales, items: state.saleItems };
}

export async function getAssistantFacts(client?: SupabaseClient) {
  const state = await getState(client);
  return assistantFacts(state);
}

export async function resetDemoData() {
  if (persistenceMode() === "supabase") {
    throw new DomainError("NOT_SUPPORTED", "Demo reset is only available in local development mode");
  }
  return resetLocalDemoData();
}

export async function getSaleDetail(id: string, client?: SupabaseClient) {
  const state = await getState(client);
  const sale = state.sales.find((entry) => entry.id === id);
  if (!sale) throw new DomainError("SALE_NOT_FOUND", "Bill was not found");
  return {
    sale,
    items: state.saleItems.filter((item) => item.saleId === id),
    settings: state.settings,
  };
}
