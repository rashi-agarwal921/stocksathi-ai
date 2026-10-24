import { NextResponse } from "next/server";
import { DomainError } from "./domain/types";

export function jsonError(error: unknown) {
  if (error instanceof DomainError) {
    const status =
      error.code === "UNAUTHENTICATED"
        ? 401
        : error.code === "FORBIDDEN"
          ? 403
          : error.code === "INSUFFICIENT_STOCK" || error.code === "DUPLICATE_SKU"
            ? 409
            : error.code === "PRODUCT_NOT_FOUND" || error.code === "SALE_NOT_FOUND" || error.code === "OFFER_NOT_FOUND"
              ? 404
              : 400;
    return NextResponse.json({ error: error.message, code: error.code }, { status });
  }
  console.error(error);
  return NextResponse.json({ error: "Unexpected server error", code: "INTERNAL" }, { status: 500 });
}

export async function readJson(request: Request) {
  try {
    return await request.json();
  } catch {
    throw new DomainError("INVALID_JSON", "Request body must be valid JSON");
  }
}
