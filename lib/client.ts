import { guestStore } from "./guest-store";

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  // If user is in Guest Demo Mode, route client-side operations to guestStore
  if (guestStore.isGuest()) {
    const method = (init?.method || "GET").toUpperCase();
    const urlObj = new URL(path, "http://localhost");
    const pathname = urlObj.pathname;
    const searchParams = urlObj.searchParams;
    let body: Record<string, unknown> = {};
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body) as Record<string, unknown>;
      } catch {
        // ignore
      }
    }

    // 1. Dashboard
    if (pathname === "/api/dashboard" && method === "GET") {
      return guestStore.getDashboard() as unknown as T;
    }

    // 2. Products
    if (pathname === "/api/products") {
      if (method === "GET") {
        return guestStore.getProducts(
          searchParams.get("q") ?? "",
          searchParams.get("status") ?? "active",
          searchParams.get("category") ?? undefined
        ) as unknown as T;
      }
      if (method === "POST") {
        return guestStore.createProduct(body) as unknown as T;
      }
    }

    // Specific product sub-routes: /api/products/[id], /api/products/[id]/restore
    const prodRestoreMatch = pathname.match(/^\/api\/products\/([^\/]+)\/restore$/);
    if (prodRestoreMatch && method === "POST") {
      return guestStore.restoreProduct(prodRestoreMatch[1]) as unknown as T;
    }

    const prodIdMatch = pathname.match(/^\/api\/products\/([^\/]+)$/);
    if (prodIdMatch) {
      if (method === "PATCH") {
        return guestStore.updateProduct(prodIdMatch[1], body) as unknown as T;
      }
      if (method === "DELETE") {
        return guestStore.archiveProduct(prodIdMatch[1]) as unknown as T;
      }
    }

    // 3. Inventory
    if (pathname === "/api/inventory") {
      if (method === "GET") {
        return guestStore.getInventory() as unknown as T;
      }
      if (method === "POST") {
        return guestStore.adjustStock(
          String(body.productId ?? ""),
          (body.type as "purchase" | "adjustment") ?? "purchase",
          Number(body.quantity ?? 0),
          String(body.reason ?? "")
        ) as unknown as T;
      }
    }

    const invReverseMatch = pathname.match(/^\/api\/inventory\/([^\/]+)\/reverse$/);
    if (invReverseMatch && method === "POST") {
      return guestStore.reverseMovement(invReverseMatch[1], String(body.reason ?? "")) as unknown as T;
    }

    // 4. POS & Sales
    if (pathname === "/api/sales/preview" && method === "POST") {
      return guestStore.previewSale(body as unknown as Parameters<typeof guestStore.previewSale>[0]) as unknown as T;
    }

    if (pathname === "/api/sales") {
      if (method === "GET") {
        return guestStore.getSales(
          searchParams.get("from") ?? undefined,
          searchParams.get("to") ?? undefined
        ) as unknown as T;
      }
      if (method === "POST") {
        return guestStore.finalizeSale(body as unknown as Parameters<typeof guestStore.finalizeSale>[0]) as unknown as T;
      }
    }

    const saleReturnMatch = pathname.match(/^\/api\/sales\/([^\/]+)\/return$/);
    if (saleReturnMatch && method === "POST") {
      return guestStore.returnSale(
        saleReturnMatch[1],
        (body.quantities as { productId: string; quantity: number }[]) ?? [],
        String(body.reason ?? ""),
        body.idempotencyKey ? String(body.idempotencyKey) : undefined
      ) as unknown as T;
    }

    const saleDetailMatch = pathname.match(/^\/api\/sales\/([^\/]+)$/);
    if (saleDetailMatch && method === "GET") {
      return guestStore.getSaleById(saleDetailMatch[1]) as unknown as T;
    }

    // 5. Offers
    if (pathname === "/api/offers") {
      if (method === "GET") {
        return guestStore.getOffers() as unknown as T;
      }
      if (method === "POST") {
        return guestStore.upsertOffer(body) as unknown as T;
      }
    }

    const offerIdMatch = pathname.match(/^\/api\/offers\/([^\/]+)$/);
    if (offerIdMatch && method === "PATCH") {
      return guestStore.toggleOffer(offerIdMatch[1], Boolean(body.active)) as unknown as T;
    }

    // 6. Settings
    if (pathname === "/api/settings") {
      if (method === "GET") {
        return guestStore.getSettings() as unknown as T;
      }
      if (method === "PUT") {
        return guestStore.updateSettings(body) as unknown as T;
      }
    }

    // 7. AI Assistant
    if (pathname === "/api/assistant" && method === "POST") {
      return guestStore.answerAssistant(String(body.question ?? "")) as unknown as T;
    }
  }

  // Authenticated real network request for registered users
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }
  return payload as T;
}
