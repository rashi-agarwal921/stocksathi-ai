import { roundMoney } from "../utils";
import { isOfferActive, offerAppliesToProduct } from "./offers";
import {
  DomainError,
  type BillDiscountType,
  type BillInput,
  type ComputedBill,
  type ComputedLine,
  type Offer,
  type Product,
} from "./types";

export function computeBill(
  products: Product[],
  offers: Offer[],
  input: Omit<BillInput, "idempotencyKey">,
  at = new Date(),
): ComputedBill {
  if (!input.items.length) {
    throw new DomainError("EMPTY_CART", "Add at least one product to the bill");
  }

  const merged = mergeQuantities(input.items);
  const lines: ComputedLine[] = merged.map((item) => {
    if (!Number.isFinite(item.quantity) || item.quantity <= 0) {
      throw new DomainError("INVALID_QUANTITY", "Quantities must be greater than zero");
    }
    const product = products.find((entry) => entry.id === item.productId);
    if (!product || product.status !== "active") {
      throw new DomainError("PRODUCT_UNAVAILABLE", "One or more products are unavailable");
    }
    const lineSubtotal = roundMoney(product.sellingPrice * item.quantity);
    return {
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unit: product.unit,
      availableStock: product.currentStock,
      unitPrice: product.sellingPrice,
      purchasePrice: product.purchasePrice,
      quantity: item.quantity,
      lineDiscount: 0,
      lineSubtotal,
      lineTotal: lineSubtotal,
    };
  });

  const subtotal = roundMoney(lines.reduce((sum, line) => sum + line.lineSubtotal, 0));
  const { offer, notice } = resolveOffer(offers, input.offerId, at);
  let offerDiscount = 0;
  let finalOffer = offer;
  let offerNotice = notice;

  if (finalOffer) {
    const calcDiscount = calculateOfferDiscount(finalOffer, lines, products);
    if (finalOffer.minPurchase && subtotal < finalOffer.minPurchase) {
      offerNotice = `Offer "${finalOffer.name}" requires a minimum purchase of ₹${finalOffer.minPurchase}. Proceeding without offer discount.`;
      finalOffer = null;
    } else if (calcDiscount <= 0) {
      offerNotice = `Offer "${finalOffer.name}" does not apply to items in the current cart. Proceeding without offer discount.`;
      finalOffer = null;
    } else {
      offerDiscount = calcDiscount;
      allocateDiscount(lines, offerDiscount);
    }
  }

  const remaining = roundMoney(subtotal - offerDiscount);
  const billDiscount = calculateBillDiscount(remaining, input.billDiscountType, input.billDiscountValue);
  const total = roundMoney(Math.max(0, remaining - billDiscount));

  return {
    lines,
    subtotal,
    offerDiscount,
    billDiscount,
    total,
    offer: finalOffer,
    offerNotice: offerNotice || null,
    billDiscountType: input.billDiscountType,
    billDiscountValue: input.billDiscountValue,
  };
}

export function eligibleOffers(offers: Offer[], products: Product[], items: BillInput["items"], at = new Date()) {
  return offers.filter((offer) => {
    if (!isOfferActive(offer, at)) return false;
    try {
      const bill = computeBill(products, offers, {
        items,
        billDiscountType: "none",
        billDiscountValue: 0,
        offerId: offer.id,
      }, at);
      return bill.offerDiscount > 0;
    } catch {
      return false;
    }
  });
}

function resolveOffer(offers: Offer[], offerId: string | null | undefined, at: Date): { offer: Offer | null; notice: string | null } {
  if (!offerId) return { offer: null, notice: null };
  const found = offers.find((entry) => entry.id === offerId);
  if (!found) {
    return { offer: null, notice: "Selected offer was not found and has been removed from the bill." };
  }
  if (!isOfferActive(found, at)) {
    return {
      offer: null,
      notice: `Selected offer "${found.name}" is inactive or outside its valid date range and was not applied.`,
    };
  }
  return { offer: found, notice: null };
}

function calculateOfferDiscount(offer: Offer, lines: ComputedLine[], products: Product[]) {
  const matching = lines.filter((line) => {
    const product = products.find((entry) => entry.id === line.productId);
    return product ? offerAppliesToProduct(offer, product) : false;
  });
  const matchingSubtotal = roundMoney(matching.reduce((sum, line) => sum + line.lineSubtotal, 0));

  if (offer.type === "percentage") {
    return roundMoney(matchingSubtotal * ((offer.percentOff ?? 0) / 100));
  }

  if (offer.type === "fixed") {
    return roundMoney(Math.min(offer.amountOff ?? 0, matchingSubtotal));
  }

  const buyQty = offer.buyQty ?? 0;
  const getQty = offer.getQty ?? 0;
  if (buyQty <= 0 || getQty <= 0) return 0;
  const group = buyQty + getQty;
  let discount = 0;
  for (const line of matching) {
    const freeQty = Math.floor(line.quantity / group) * getQty;
    discount += roundMoney(freeQty * line.unitPrice);
  }
  return roundMoney(Math.min(discount, matchingSubtotal));
}

function calculateBillDiscount(remaining: number, type: BillDiscountType, value: number) {
  if (type === "none" || !value) return 0;
  if (!Number.isFinite(value) || value < 0) {
    throw new DomainError("INVALID_DISCOUNT", "Discount value cannot be negative");
  }
  if (type === "percent") {
    if (value > 100) throw new DomainError("INVALID_DISCOUNT", "Percentage discount cannot exceed 100%");
    return roundMoney(remaining * (value / 100));
  }
  if (value > remaining) {
    throw new DomainError("INVALID_DISCOUNT", "Fixed discount cannot exceed the payable amount");
  }
  return roundMoney(value);
}

function allocateDiscount(lines: ComputedLine[], discount: number) {
  const subtotal = lines.reduce((sum, line) => sum + line.lineSubtotal, 0);
  if (subtotal <= 0) return;
  let allocated = 0;
  lines.forEach((line, index) => {
    const share =
      index === lines.length - 1
        ? roundMoney(discount - allocated)
        : roundMoney((line.lineSubtotal / subtotal) * discount);
    line.lineDiscount = Math.min(line.lineSubtotal, Math.max(0, share));
    line.lineTotal = roundMoney(line.lineSubtotal - line.lineDiscount);
    allocated = roundMoney(allocated + line.lineDiscount);
  });
}

function mergeQuantities(items: BillInput["items"]) {
  const map = new Map<string, number>();
  for (const item of items) {
    map.set(item.productId, (map.get(item.productId) ?? 0) + item.quantity);
  }
  return [...map.entries()].map(([productId, quantity]) => ({ productId, quantity }));
}
