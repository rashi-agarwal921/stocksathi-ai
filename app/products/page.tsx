"use client";

import { Button } from "@/components/ui/button";
import { Badge, Card } from "@/components/ui/card";
import { Input, Label, Select } from "@/components/ui/field";
import { api } from "@/lib/client";
import { PRODUCT_UNITS, type Product } from "@/lib/domain/types";
import { formatINR, formatQty } from "@/lib/utils";
import {
  AlertCircle,
  Archive,
  ArrowUpDown,
  CheckCircle2,
  Filter,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";

const emptyForm = {
  name: "",
  sku: "",
  barcode: "",
  category: "",
  unit: "pcs",
  purchasePrice: "",
  sellingPrice: "",
  currentStock: "",
  minStock: "",
  expiryDate: "",
};

export default function ProductsPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("active");
  const [sort, setSort] = useState("name");
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function load() {
    try {
      const data = await api<{ products: Product[] }>(
        `/api/products?status=${status}&q=${encodeURIComponent(query)}`
      );
      setProducts(data.products);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load products");
    }
  }

  useEffect(() => {
    let active = true;
    api<{ products: Product[] }>(
      `/api/products?status=${status}&q=${encodeURIComponent(query)}`
    )
      .then((data) => {
        if (!active) return;
        setProducts(data.products);
      })
      .catch((err: Error) => {
        if (!active) return;
        setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [query, status]);

  const sorted = useMemo(() => {
    return [...products].sort((a, b) => {
      if (sort === "stock") return a.currentStock - b.currentStock;
      if (sort === "price") return a.sellingPrice - b.sellingPrice;
      return a.name.localeCompare(b.name);
    });
  }, [products, sort]);

  function openAddModal() {
    setEditing(null);
    setForm(emptyForm);
    setError("");
    setMessage("");
    setDrawerOpen(true);
  }

  function fill(product?: Product) {
    if (!product) {
      setEditing(null);
      setForm(emptyForm);
      setDrawerOpen(false);
      return;
    }
    setEditing(product.id);
    setForm({
      name: product.name,
      sku: product.sku,
      barcode: product.barcode ?? "",
      category: product.category,
      unit: product.unit,
      purchasePrice: String(product.purchasePrice),
      sellingPrice: String(product.sellingPrice),
      currentStock: String(product.currentStock),
      minStock: String(product.minStock),
      expiryDate: product.expiryDate ?? "",
    });
    setError("");
    setMessage("");
    setDrawerOpen(true);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);
    const payload = {
      ...form,
      purchasePrice: Number(form.purchasePrice),
      sellingPrice: Number(form.sellingPrice),
      currentStock: Number(form.currentStock),
      minStock: Number(form.minStock),
      barcode: form.barcode || null,
      expiryDate: form.expiryDate || null,
    };
    try {
      if (editing) {
        await api(`/api/products/${editing}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        setMessage("Product updated successfully.");
      } else {
        await api("/api/products", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        setMessage("Product created successfully.");
      }
      fill();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setIsSubmitting(false);
    }
  }

  async function archive(id: string) {
    try {
      await api(`/api/products/${id}`, { method: "DELETE" });
      setMessage("Product archived.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Archive failed");
    }
  }

  async function restore(id: string) {
    try {
      await api(`/api/products/${id}/restore`, { method: "POST" });
      setMessage("Product restored to active catalog.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Restore failed");
    }
  }

  function resetFilters() {
    setQuery("");
    setStatus("active");
    setSort("name");
  }

  return (
    <div className="space-y-6">
      {/* Top Header Section */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-emerald-950 sm:text-3xl">
            Products
          </h1>
          <p className="mt-1 text-sm text-emerald-800/80">
            Manage your grocery store catalog, pricing, and stock thresholds. Demo SKUs begin with <code className="rounded bg-emerald-50 px-1.5 py-0.5 font-mono text-xs text-emerald-900 border border-emerald-200/60">DEMO-</code>.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button
            type="button"
            onClick={openAddModal}
            className="shadow-sm shadow-emerald-900/10 hover:shadow"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Notifications / Alerts */}
      {message ? (
        <div className="flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-900 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>{message}</span>
          </div>
          <button
            type="button"
            onClick={() => setMessage("")}
            className="text-emerald-700/70 hover:text-emerald-900"
            aria-label="Dismiss message"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {error ? (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50/90 px-4 py-3 text-sm text-red-900 shadow-sm animate-in fade-in duration-200">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="h-4 w-4 text-red-600 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => setError("")}
            className="text-red-700/70 hover:text-red-900"
            aria-label="Dismiss error"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      {/* Main Table Card */}
      <Card className="overflow-hidden border border-emerald-100/80 shadow-xs">
        {/* Compact Toolbar */}
        <div className="border-b border-emerald-100/70 bg-emerald-50/30 p-3.5 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            {/* Search Input with Icon */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-800/50 pointer-events-none" />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search products by name or SKU..."
                className="pl-9 h-9 text-xs sm:text-sm bg-white"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-emerald-700/60 hover:text-emerald-900 p-0.5"
                  aria-label="Clear search"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filters & Sorting */}
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-emerald-800/60 hidden sm:inline" />
                <Select
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                  className="h-9 w-auto text-xs sm:text-sm bg-white min-w-[110px]"
                >
                  <option value="active">Active Only</option>
                  <option value="archived">Archived</option>
                  <option value="all">All Status</option>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="h-3.5 w-3.5 text-emerald-800/60 hidden sm:inline" />
                <Select
                  value={sort}
                  onChange={(event) => setSort(event.target.value)}
                  className="h-9 w-auto text-xs sm:text-sm bg-white min-w-[130px]"
                >
                  <option value="name">Sort by Name</option>
                  <option value="stock">Sort by Stock</option>
                  <option value="price">Sort by Price</option>
                </Select>
              </div>

              {(query || status !== "active" || sort !== "name") ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={resetFilters}
                  className="h-9 px-2.5 text-xs text-emerald-800 hover:text-emerald-950 hover:bg-emerald-100/60"
                  title="Reset all filters and sorting"
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1" />
                  <span>Reset Filters</span>
                </Button>
              ) : null}

              <span className="hidden sm:inline-block h-4 w-[1px] bg-emerald-200/80 mx-1" />

              <div className="text-xs font-medium text-emerald-800/70 py-1 px-2 rounded-md bg-white border border-emerald-100">
                {sorted.length} {sorted.length === 1 ? "item" : "items"}
              </div>
            </div>
          </div>
        </div>

        {/* Table View */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-emerald-100 bg-emerald-50/20 text-xs font-semibold uppercase tracking-wider text-emerald-900/70">
              <tr>
                <th scope="col" className="px-4 py-3 sm:px-6">Product Details</th>
                <th scope="col" className="px-4 py-3 sm:px-6">Category</th>
                <th scope="col" className="px-4 py-3 sm:px-6">Stock Status</th>
                <th scope="col" className="px-4 py-3 sm:px-6">Unit Price</th>
                <th scope="col" className="px-4 py-3 sm:px-6 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-50">
              {sorted.map((product) => {
                const isLowStock = product.currentStock <= product.minStock;
                const isOutOfStock = product.currentStock <= 0;

                return (
                  <tr
                    key={product.id}
                    className="group transition-colors hover:bg-emerald-50/40"
                  >
                    {/* Product Name & SKU */}
                    <td className="px-4 py-3.5 sm:px-6">
                      <div className="flex items-start gap-3">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-50 border border-emerald-100/80 text-emerald-700">
                          <Package className="h-4 w-4" />
                        </div>
                        <div>
                          <div className="font-semibold text-emerald-950 group-hover:text-emerald-800">
                            {product.name}
                          </div>
                          <div className="flex items-center gap-2 text-xs text-emerald-800/60">
                            <span className="font-mono">{product.sku}</span>
                            {product.barcode ? (
                              <>
                                <span>•</span>
                                <span>{product.barcode}</span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* Category */}
                    <td className="px-4 py-3.5 sm:px-6 whitespace-nowrap">
                      <span className="inline-flex items-center rounded-md bg-emerald-50/80 px-2 py-1 text-xs font-medium text-emerald-800 border border-emerald-100/60">
                        {product.category}
                      </span>
                    </td>

                    {/* Stock */}
                    <td className="px-4 py-3.5 sm:px-6 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-emerald-950">
                          {formatQty(product.currentStock, product.unit)}
                        </span>
                        {isOutOfStock ? (
                          <Badge tone="danger">Out of stock</Badge>
                        ) : isLowStock ? (
                          <Badge tone="warning">Low stock</Badge>
                        ) : (
                          <span className="text-xs text-emerald-800/60">
                            (Min: {product.minStock})
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Pricing */}
                    <td className="px-4 py-3.5 sm:px-6 whitespace-nowrap">
                      <div className="font-semibold text-emerald-950">
                        {formatINR(product.sellingPrice)}
                      </div>
                      <div className="text-xs text-emerald-800/60">
                        Cost: {formatINR(product.purchasePrice)}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="px-4 py-3.5 sm:px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => fill(product)}
                          className="h-8 px-2.5 text-xs text-emerald-900 border-emerald-200 hover:bg-emerald-50 hover:border-emerald-300"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </Button>

                        {product.status === "active" ? (
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => archive(product.id)}
                            className="h-8 px-2.5 text-xs text-emerald-800/70 hover:text-red-700 hover:bg-red-50"
                            title="Archive product"
                          >
                            <Archive className="h-3.5 w-3.5" />
                            <span className="hidden sm:inline">Archive</span>
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => restore(product.id)}
                            className="h-8 px-2.5 text-xs text-emerald-800 bg-emerald-50 border-emerald-200 hover:bg-emerald-100 hover:text-emerald-950"
                            title="Restore product to active status"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                            <span>Restore</span>
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {sorted.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 mb-3">
                <SlidersHorizontal className="h-6 w-6" />
              </div>
              <p className="text-base font-medium text-emerald-950">No products found</p>
              <p className="mt-1 text-sm text-emerald-800/70 max-w-sm">
                {query
                  ? `No products matched "${query}". Try adjusting your search query or status filter.`
                  : "No products available for this filter. Click 'Add Product' to create one."}
              </p>
              {query && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setQuery("")}
                  className="mt-4 text-xs h-8"
                >
                  Clear search filter
                </Button>
              )}
            </div>
          ) : null}
        </div>
      </Card>

      {/* Slide-over Right Drawer for Add / Edit Product */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-50 overflow-hidden"
          role="dialog"
          aria-modal="true"
        >
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-emerald-950/40 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
            onClick={() => fill()}
            aria-hidden="true"
          />

          <div className="fixed inset-y-0 right-0 flex max-w-full pl-10">
            <div className="w-screen max-w-md transform transition-all ease-in-out duration-300 shadow-2xl bg-white border-l border-emerald-100 flex flex-col">
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-emerald-100 bg-emerald-50/40 px-6 py-4.5">
                <div>
                  <h2 className="text-lg font-semibold text-emerald-950">
                    {editing ? "Edit Product" : "Add New Product"}
                  </h2>
                  <p className="text-xs text-emerald-800/70 mt-0.5">
                    {editing
                      ? "Update existing grocery catalog details and pricing."
                      : "Fill in the required information to register a product."}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => fill()}
                  className="rounded-lg p-1.5 text-emerald-800/70 hover:bg-emerald-100 hover:text-emerald-950 transition"
                  aria-label="Close drawer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Drawer Form Body */}
              <form
                id="product-drawer-form"
                className="flex-1 overflow-y-auto p-6 space-y-4"
                onSubmit={save}
              >
                <div>
                  <Label htmlFor="name">
                    Product Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="name"
                    required
                    placeholder="e.g. Fortune Sunlite Sunflower Oil 1L"
                    value={form.name}
                    onChange={(event) =>
                      setForm({ ...form, name: event.target.value })
                    }
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="sku">
                      SKU <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="sku"
                      required
                      placeholder="e.g. OIL-SUN-1L"
                      value={form.sku}
                      onChange={(event) =>
                        setForm({ ...form, sku: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="barcode">Barcode</Label>
                    <Input
                      id="barcode"
                      placeholder="e.g. 890123456789"
                      value={form.barcode}
                      onChange={(event) =>
                        setForm({ ...form, barcode: event.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="category">
                      Category <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="category"
                      required
                      placeholder="e.g. Edible Oils, Dairy"
                      value={form.category}
                      onChange={(event) =>
                        setForm({ ...form, category: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="unit">Unit</Label>
                    <Select
                      id="unit"
                      value={form.unit}
                      onChange={(event) =>
                        setForm({ ...form, unit: event.target.value })
                      }
                    >
                      {PRODUCT_UNITS.map((unit) => (
                        <option key={unit} value={unit}>
                          {unit}
                        </option>
                      ))}
                    </Select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <Label htmlFor="purchasePrice">
                      Purchase Price (₹) <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="purchasePrice"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={form.purchasePrice}
                      onChange={(event) =>
                        setForm({ ...form, purchasePrice: event.target.value })
                      }
                    />
                  </div>
                  <div>
                    <Label htmlFor="sellingPrice">
                      Selling Price (₹) <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="sellingPrice"
                      type="number"
                      min={0}
                      step="0.01"
                      required
                      placeholder="0.00"
                      value={form.sellingPrice}
                      onChange={(event) =>
                        setForm({ ...form, sellingPrice: event.target.value })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="currentStock">
                      Initial Stock{" "}
                      {editing ? (
                        <span className="text-xs text-emerald-800/60 font-normal">
                          (Locked)
                        </span>
                      ) : (
                        <span className="text-red-500">*</span>
                      )}
                    </Label>
                    <Input
                      id="currentStock"
                      type="number"
                      min={0}
                      step="0.001"
                      required
                      disabled={Boolean(editing)}
                      placeholder="0"
                      value={form.currentStock}
                      onChange={(event) =>
                        setForm({ ...form, currentStock: event.target.value })
                      }
                    />
                    {editing ? (
                      <p className="mt-1 text-[11px] text-emerald-800/70">
                        Use Inventory ledger to record stock changes.
                      </p>
                    ) : null}
                  </div>
                  <div>
                    <Label htmlFor="minStock">
                      Min Alert Stock <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      id="minStock"
                      type="number"
                      min={0}
                      step="0.001"
                      required
                      placeholder="5"
                      value={form.minStock}
                      onChange={(event) =>
                        setForm({ ...form, minStock: event.target.value })
                      }
                    />
                  </div>
                </div>

                <div>
                  <Label htmlFor="expiryDate">Expiry Date</Label>
                  <Input
                    id="expiryDate"
                    type="date"
                    value={form.expiryDate}
                    onChange={(event) =>
                      setForm({ ...form, expiryDate: event.target.value })
                    }
                  />
                </div>
              </form>

              {/* Drawer Footer Actions */}
              <div className="border-t border-emerald-100 bg-emerald-50/20 px-6 py-4 flex items-center justify-end gap-3">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => fill()}
                  disabled={isSubmitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  form="product-drawer-form"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <>
                      <RefreshCw className="h-4 w-4 animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : editing ? (
                    "Save Changes"
                  ) : (
                    "Add Product"
                  )}
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

