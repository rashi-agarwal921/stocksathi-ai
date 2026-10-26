import { z } from "zod";
import { DomainError, OFFER_TYPES, type Offer, type Product } from "./types";
import { roundMoney } from "../utils";

export const offerInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(OFFER_TYPES),
    percentOff: z.number().finite().min(0).max(100).optional().nullable(),
    amountOff: z.number().finite().min(0).optional().nullable(),
    buyQty: z.number().int().positive().optional().nullable(),
    getQty: z.number().int().positive().optional().nullable(),
    appliesToProductId: z.string().uuid().optional().nullable(),
    minPurchase: z.number().finite().min(0).optional().nullable(),
    startsAt: z.string().refine((val) => !isNaN(Date.parse(val)), "Invalid startsAt datetime"),
    endsAt: z.string().refine((val) => !isNaN(Date.parse(val)), "Invalid endsAt datetime"),
    active: z.boolean(),
    stackable: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (new Date(value.endsAt).getTime() <= new Date(value.startsAt).getTime()) {
      ctx.addIssue({ code: "custom", message: "Offer end must be after start", path: ["endsAt"] });
    }
    if (value.type === "percentage" && (value.percentOff === null || value.percentOff === undefined)) {
      ctx.addIssue({ code: "custom", message: "Percentage offers require percentOff", path: ["percentOff"] });
    }
    if (value.type === "fixed" && (value.amountOff === null || value.amountOff === undefined)) {
      ctx.addIssue({ code: "custom", message: "Fixed offers require amountOff", path: ["amountOff"] });
    }
    if (value.type === "buy_x_get_y") {
      if (!value.buyQty || !value.getQty) {
        ctx.addIssue({ code: "custom", message: "Buy X Get Y offers require buyQty and getQty", path: ["buyQty"] });
      }
    }
  });

export type OfferInput = z.infer<typeof offerInputSchema>;

export function parseOfferInput(raw: unknown) {
  const parsed = offerInputSchema.safeParse(normalizeOffer(raw));
  if (!parsed.success) {
    throw new DomainError("INVALID_OFFER", parsed.error.issues[0]?.message ?? "Invalid offer data");
  }
  const data = parsed.data;
  return {
    ...data,
    percentOff: data.type === "percentage" ? data.percentOff ?? 0 : null,
    amountOff: data.type === "fixed" ? roundMoney(data.amountOff ?? 0) : null,
    buyQty: data.type === "buy_x_get_y" ? data.buyQty ?? null : null,
    getQty: data.type === "buy_x_get_y" ? data.getQty ?? null : null,
    appliesToProductId: data.appliesToProductId ?? null,
    minPurchase: data.minPurchase ?? null,
    stackable: data.stackable ?? false,
  };
}

function normalizeOffer(raw: unknown) {
  if (!raw || typeof raw !== "object") return raw;
  const value = { ...(raw as Record<string, unknown>) };
  for (const key of ["percentOff", "amountOff", "buyQty", "getQty", "minPurchase"]) {
    if (value[key] === "") value[key] = null;
    if (typeof value[key] === "string") value[key] = Number(value[key]);
  }
  if (value.appliesToProductId === "") value.appliesToProductId = null;
  return value;
}

export function isOfferActive(offer: Offer, at = new Date()) {
  if (!offer.active) return false;
  const time = at.getTime();
  return time >= new Date(offer.startsAt).getTime() && time <= new Date(offer.endsAt).getTime();
}

export function offerAppliesToProduct(offer: Offer, product: Product) {
  if (!offer.appliesToProductId) return true;
  return offer.appliesToProductId === product.id;
}
