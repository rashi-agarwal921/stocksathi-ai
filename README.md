# StockSathi AI — Grocery POS & Inventory Management System

StockSathi AI is a production-grade Grocery POS, Inventory, and Offer Management application engineered with Next.js App Router, TypeScript, Tailwind CSS, and Supabase PostgreSQL.

---

## 🌟 Key Features

1. **Dashboard**
   - Live metrics derived directly from stored transactions: Today's Net Sales, Bill Count, Products in Stock, and Low-Stock alerts.
   - 7-day revenue trend chart via Recharts.
   - Top-selling products and urgent replenishment suggestions.
   - No hardcoded numbers or decorative placeholders.

2. **POS Billing**
   - Instant search across product names, SKUs, and barcodes.
   - Real-time cart calculation and item quantity management.
   - Server-validated pricing: cart totals, eligible offers, and extra percentage or fixed discounts are calculated on the server.
   - Atomic checkout with idempotency protection and printable receipts.

3. **Product Catalog**
   - Manage grocery products with category classification, unit measurements (`kg`, `g`, `l`, `ml`, `pcs`, `pack`, `dozen`), purchase and selling prices, minimum stock alerts, and optional expiry dates.
   - SKU uniqueness enforcement and barcode lookups.
   - Product archiving support without breaking historical sale records.

4. **Inventory Ledger**
   - Stock movements for purchases, manual adjustments (with mandatory reason tracking), sales deductions, and returns.
   - Automatic opening stock entry creation upon product addition.

5. **Offers & Discounts Engine**
   - Supports Percentage discounts, Fixed-amount discounts, and Buy X Get Y deals.
   - Validation for date intervals, minimum cart purchase amounts, and product-specific restrictions.
   - Server-enforced eligibility prevents invalid discount stacking.

6. **Sales History & Returns**
   - Comprehensive audit log with invoice lookup and date range filters.
   - Gross revenue, discount subtotals, net revenue, and reliable profit estimates (calculated only when cost data exists).
   - CSV export for external reporting.
   - Partial or complete item returns with automatic stock restoration and inventory ledger journaling.

7. **AI Grocery Assistant**
   - Grounded queries answering questions regarding low stock, weekly bestsellers, reorder needs, upcoming expiry dates, and slow-moving items.
   - Fully functional without an AI API key using server-verified facts; activates OpenAI responses when `OPENAI_API_KEY` is provided.
   - Read-only assistant design: AI cannot mutate inventory, finalize bills, or activate offers autonomously.

8. **Dual-Persistence Architecture**
   - **Production:** Supabase PostgreSQL with atomic RPC functions (`finalize_sale`, `adjust_stock`, `return_sale_items`, `create_product_with_opening_stock`) and Row Level Security (RLS).
   - **Local Development:** Built-in atomic JSON persistence (`.data/stocksathi.json`) when Supabase credentials are not provided. The current storage engine is transparently badged in the UI.

---

## 🚀 Quick Start

### 1. Prerequisites
- Node.js 18.18+ or 20+
- npm, pnpm, or yarn

### 2. Installation
```bash
git clone <repository_url>
cd stocksathi-ai
npm install
```

### 3. Environment Configuration
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```

For local development without cloud services, no environment variables are strictly required—the application will start in **Local Development Mode** with sample grocery data seeded.

To connect to Supabase:
```env
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

To enable AI model natural language answers:
```env
OPENAI_API_KEY=your-openai-api-key
OPENAI_MODEL=gpt-4o-mini
```

### 4. Running the Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🗄️ Database Setup (Supabase)

1. Create a project in [Supabase](https://supabase.com).
2. Open the **SQL Editor** in your Supabase dashboard.
3. Run the migration script located at [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql).
4. Run the seed script located at [`supabase/seed.sql`](supabase/seed.sql) to populate demo grocery products and offers.
5. In your project settings, copy the **Project URL**, **Anon Key**, and **Service Role Key** into `.env.local`.

---

## 🧪 Testing & Verification

Run the full automated test suite:
```bash
npm run test
```

Type check:
```bash
npm run typecheck
```

Lint code:
```bash
npm run lint
```

Production build:
```bash
npm run build
```

---

## 🔒 Security Architecture

- **Least Privilege:** Supabase service-role keys are strictly server-side and never exposed to the browser.
- **Row-Level Security:** RLS policies restrict direct public modifications. All mutations are performed via authenticated server endpoints or security-definer RPCs.
- **Transaction Safety:** POS checkouts lock stock rows (`SELECT ... FOR UPDATE`) in PostgreSQL, preventing overselling under concurrent requests.
- **Idempotency:** Unique idempotency tokens prevent duplicate charges or double stock deductions on network retries.
