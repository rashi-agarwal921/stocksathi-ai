export const PRODUCT_UNITS = ["kg", "g", "l", "ml", "pcs", "pack", "dozen"] as const;
export const PRODUCT_STATUSES = ["active", "archived"] as const;
export const OFFER_TYPES = ["percentage", "fixed", "buy_x_get_y"] as const;
export const MOVEMENT_TYPES = ["purchase", "sale", "return", "adjustment"] as const;
export const SALE_STATUSES = ["finalized", "cancelled"] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];
export type ProductStatus = (typeof PRODUCT_STATUSES)[number];
export type OfferType = (typeof OFFER_TYPES)[number];
export type MovementType = (typeof MOVEMENT_TYPES)[number];
export type SaleStatus = (typeof SALE_STATUSES)[number];
export type BillDiscountType = "none" | "percent" | "fixed";

export type Product = {
  id: string;
  shopId?: string;
  name: string;
  sku: string;
  barcode: string | null;
  category: string;
  unit: ProductUnit;
  purchasePrice: number;
  sellingPrice: number;
  currentStock: number;
  minStock: number;
  expiryDate: string | null;
  status: ProductStatus;
  createdAt: string;
  updatedAt: string;
};

export type Offer = {
  id: string;
  shopId?: string;
  name: string;
  type: OfferType;
  percentOff: number | null;
  amountOff: number | null;
  buyQty: number | null;
  getQty: number | null;
  appliesToProductId: string | null;
  minPurchase: number | null;
  startsAt: string;
  endsAt: string;
  active: boolean;
  stackable: boolean;
  createdAt: string;
  updatedAt: string;
};

export type SaleItem = {
  id: string;
  shopId?: string;
  saleId: string;
  productId: string;
  productNameSnapshot: string;
  skuSnapshot: string;
  unitPriceSnapshot: number;
  purchasePriceSnapshot: number;
  quantity: number;
  lineDiscount: number;
  lineTotal: number;
};

export type Sale = {
  id: string;
  shopId?: string;
  invoiceNumber: string;
  idempotencyKey: string;
  status: SaleStatus;
  subtotal: number;
  offerDiscount: number;
  billDiscount: number;
  total: number;
  offerId: string | null;
  offerNameSnapshot: string | null;
  billDiscountType: BillDiscountType;
  billDiscountValue: number;
  createdAt: string;
};

export type InventoryMovement = {
  id: string;
  shopId?: string;
  productId: string;
  type: MovementType;
  quantityDelta: number;
  reason: string;
  referenceSaleId: string | null;
  createdAt: string;
};

export type StoreSettings = {
  shopId?: string;
  storeName: string;
  address: string;
  phone: string;
  gstin: string;
};

export type CartLineInput = {
  productId: string;
  quantity: number;
};

export type BillInput = {
  items: CartLineInput[];
  billDiscountType: BillDiscountType;
  billDiscountValue: number;
  offerId?: string | null;
  idempotencyKey: string;
};

export type ComputedLine = {
  productId: string;
  name: string;
  sku: string;
  unit: ProductUnit;
  availableStock: number;
  unitPrice: number;
  purchasePrice: number;
  quantity: number;
  lineDiscount: number;
  lineSubtotal: number;
  lineTotal: number;
};

export type ComputedBill = {
  lines: ComputedLine[];
  subtotal: number;
  offerDiscount: number;
  billDiscount: number;
  total: number;
  offer: Offer | null;
  offerNotice?: string | null;
  billDiscountType: BillDiscountType;
  billDiscountValue: number;
};

export type AppState = {
  products: Product[];
  offers: Offer[];
  sales: Sale[];
  saleItems: SaleItem[];
  movements: InventoryMovement[];
  settings: StoreSettings;
};

export class DomainError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = "DomainError";
  }
}
