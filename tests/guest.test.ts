import { describe, it, expect, beforeEach } from 'vitest';
import { guestStore } from '../lib/guest-store';

describe('Guest Demo Mode & In-Memory Store Isolation', () => {
  beforeEach(() => {
    // Reset guest session before each test
    guestStore.reset();
  });

  it('initializes with sample demo products, offers and dashboard', () => {
    const { products } = guestStore.getProducts();
    expect(products.length).toBeGreaterThan(0);
    expect(products.some((p) => p.name.includes('Basmati Rice'))).toBe(true);

    const { offers } = guestStore.getOffers();
    expect(offers.length).toBeGreaterThan(0);

    const dashboard = guestStore.getDashboard();
    expect(dashboard.productsInStock).toBeGreaterThan(0);
    expect(dashboard.replenishment).toBeDefined();
  });

  it('allows safe temporary in-memory product creation and mutation', () => {
    const initialCount = guestStore.getProducts().products.length;
    
    // Add product
    const { products } = guestStore.createProduct({
      name: 'Demo Organic Tea',
      category: 'Beverages',
      unit: 'pack',
      purchasePrice: 120,
      sellingPrice: 180,
      currentStock: 25,
      minStock: 5,
      sku: 'GUEST-TEA-001',
    });

    expect(products.length).toBe(initialCount + 1);
    const created = products.find((p) => p.sku === 'GUEST-TEA-001');
    expect(created).toBeDefined();
    expect(created?.name).toBe('Demo Organic Tea');

    // Update stock quantity via purchase adjustment
    guestStore.adjustStock(created!.id, 'purchase', 10, 'Guest test stock receipt');
    const updated = guestStore.getProducts().products.find((p) => p.id === created!.id);
    expect(updated?.currentStock).toBe(35);
  });

  it('allows POS sale preview and finalization completely in memory without hitting APIs', () => {
    const { products } = guestStore.getProducts();
    const rice = products.find((p) => p.name.includes('Basmati Rice'))!;
    const initialStock = rice.currentStock;

    // Preview sale
    const preview = guestStore.previewSale({
      items: [{ productId: rice.id, quantity: 2 }],
      billDiscountType: 'none',
      billDiscountValue: 0,
    });
    expect(preview.subtotal).toBe(rice.sellingPrice * 2);

    // Finalize sale
    const { sale, items } = guestStore.finalizeSale({
      items: [{ productId: rice.id, quantity: 2 }],
      billDiscountType: 'none',
      billDiscountValue: 0,
      idempotencyKey: 'guest-pos-test-1',
    });

    expect(sale.id).toBeDefined();
    expect(items.length).toBe(1);
    expect(sale.total).toBe(preview.total);

    // Stock should be deducted in memory
    const updatedRice = guestStore.getProducts().products.find((p) => p.id === rice.id)!;
    expect(updatedRice.currentStock).toBe(initialStock - 2);

    // Sale should appear in sales list
    const { sales } = guestStore.getSales();
    expect(sales.some((s) => s.id === sale.id)).toBe(true);
  });

  it('resets all changes on reset() without persisting any temporary changes', () => {
    const initialProducts = guestStore.getProducts().products.length;

    // Make temporary changes
    guestStore.createProduct({
      name: 'Temporary Item',
      category: 'Snacks',
      unit: 'pcs',
      purchasePrice: 10,
      sellingPrice: 20,
      currentStock: 100,
      minStock: 10,
      sku: 'TEMP-SNACK-999',
    });
    expect(guestStore.getProducts().products.length).toBe(initialProducts + 1);

    // Reset session (simulating page reload or exiting guest mode)
    guestStore.reset();

    const { products } = guestStore.getProducts();
    expect(products.length).toBe(initialProducts);
    expect(products.some((p) => p.sku === 'TEMP-SNACK-999')).toBe(false);
  });

  it('answers AI store fact queries using sample verified data with ₹0 cost', () => {
    const response = guestStore.answerAssistant('Which products have low stock?');
    expect(response.provider).toBe('database_facts');
    expect(response.configured).toBe(true);
    expect(response.answer).toBeDefined();
    expect(response.answer.length).toBeGreaterThan(0);
  });
});

describe('Root Routing & Middleware Navigation Isolation', () => {
  // Import middleware function dynamically or test its logic
  it('redirects unauthenticated root visitor (/) to /login', async () => {
    const { middleware } = await import('../middleware');
    const { NextRequest } = await import('next/server');

    const req = new NextRequest('http://localhost:3000/');
    const res = middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
  });

  it('redirects visitor on / with existing guest cookie to /login and clears stale guest cookie', async () => {
    const { middleware } = await import('../middleware');
    const { NextRequest } = await import('next/server');

    const req = new NextRequest('http://localhost:3000/', {
      headers: {
        cookie: 'stocksathi_guest_mode=1',
      },
    });
    const res = middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
    // Cookie should be deleted or expired in response
    const setCookie = res.headers.get('set-cookie');
    expect(setCookie).toBeDefined();
    expect(setCookie).toContain('stocksathi_guest_mode=');
  });

  it('allows authenticated users with auth token to access root / and other pages', async () => {
    const { middleware, AUTH_COOKIE_NAME } = await import('../middleware');
    const { NextRequest } = await import('next/server');

    const req = new NextRequest('http://localhost:3000/', {
      headers: {
        cookie: `${AUTH_COOKIE_NAME}=test-auth-token-123`,
      },
    });
    const res = middleware(req);

    // Should not redirect, should allow through (status 200)
    expect(res.status).toBe(200);
  });

  it('allows guest visitors to access subpages like /pos or /products when guest cookie is set', async () => {
    const { middleware } = await import('../middleware');
    const { NextRequest } = await import('next/server');

    const req = new NextRequest('http://localhost:3000/pos', {
      headers: {
        cookie: 'stocksathi_guest_mode=1',
      },
    });
    const res = middleware(req);

    // Guest is allowed to view UI subpage
    expect(res.status).toBe(200);
  });

  it('blocks unauthenticated visitors without guest session from accessing /pos', async () => {
    const { middleware } = await import('../middleware');
    const { NextRequest } = await import('next/server');

    const req = new NextRequest('http://localhost:3000/pos');
    const res = middleware(req);

    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('http://localhost:3000/login');
  });
});

