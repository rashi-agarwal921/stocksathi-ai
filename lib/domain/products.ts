import { z } from "zod";
import { DomainError, PRODUCT_UNITS, type Product } from "./types";
import { roundMoney } from "../utils";

export const productInputSchema = z.object({
  name: z.string().trim().min(1, "Product name is required").max(120),
  sku: z
    .string()
    .trim()
    .min(1, "SKU is required")
    .max(40)
    .regex(/^[A-Za-z0-9-]+$/, "SKU may only contain letters, numbers, and hyphens"),
  barcode: z.string().trim().max(64).optional().nullable(),
  category: z.string().trim().min(1, "Category is required").max(60),
  unit: z.enum(PRODUCT_UNITS),
  purchasePrice: z.number().finite().min(0, "Purchase price cannot be negative"),
  sellingPrice: z.number().finite().min(0, "Selling price cannot be negative"),
  currentStock: z.number().finite().min(0, "Stock cannot be negative"),
  minStock: z.number().finite().min(0, "Minimum stock cannot be negative"),
  expiryDate: z.string().date().optional().nullable(),
});

export type ProductInput = z.infer<typeof productInputSchema>;

export function parseProductInput(raw: unknown) {
  const parsed = productInputSchema.safeParse(normalizeProductNumbers(raw));
  if (!parsed.success) {
    throw new DomainError("INVALID_PRODUCT", parsed.error.issues[0]?.message ?? "Invalid product data");
  }
  const data = parsed.data;
  if (data.sellingPrice === 0 && data.purchasePrice > 0) {
    throw new DomainError("INVALID_PRODUCT", "Selling price must be greater than zero when a cost is recorded");
  }
  return {
    ...data,
    sku: data.sku.toUpperCase(),
    barcode: data.barcode?.trim() ? data.barcode.trim() : null,
    expiryDate: data.expiryDate || null,
    purchasePrice: roundMoney(data.purchasePrice),
    sellingPrice: roundMoney(data.sellingPrice),
  };
}

function normalizeProductNumbers(raw: unknown) {
  if (!raw || typeof raw !== "object") return raw;
  const value = { ...(raw as Record<string, unknown>) };
  for (const key of ["purchasePrice", "sellingPrice", "currentStock", "minStock"]) {
    if (value[key] === "" || value[key] === null || value[key] === undefined) continue;
    if (typeof value[key] === "string") value[key] = Number(value[key]);
  }
  if (value.barcode === "") value.barcode = null;
  if (value.expiryDate === "") value.expiryDate = null;
  return value;
}

export function assertUniqueSku(products: Product[], sku: string, excludeId?: string) {
  const exists = products.some(
    (product) => product.sku.toUpperCase() === sku.toUpperCase() && product.id !== excludeId,
  );
  if (exists) {
    throw new DomainError("DUPLICATE_SKU", `SKU ${sku} is already used by another product`);
  }
}

export function isLowStock(product: Product) {
  return product.status === "active" && product.currentStock <= product.minStock;
}

export function daysUntilExpiry(product: Product, now = new Date()) {
  if (!product.expiryDate) return null;
  const expiry = new Date(`${product.expiryDate}T00:00:00`);
  return Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}
