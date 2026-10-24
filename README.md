# StockSathi AI — Grocery POS & Inventory Management

A full-stack grocery store management application built with Next.js, TypeScript, and Supabase. StockSathi helps manage products, inventory, billing, discounts, and sales from one dashboard.

## Features

* **Dashboard:** Sales summaries, inventory metrics, low-stock alerts, and sales trends.
* **POS Billing:** Product search, cart management, server-side price calculations, discounts, and printable invoices.
* **Product Management:** Grocery catalog, SKU tracking, pricing, stock thresholds, and product archiving.
* **Inventory Ledger:** Stock adjustments, sales deductions, returns, and movement history.
* **Offers & Discounts:** Percentage discounts, fixed discounts, and Buy X Get Y offers.
* **Sales History:** Invoice history, revenue summaries, CSV export, and item returns.
* **AI Grocery Assistant:** Answers inventory and sales questions using available store data. OpenAI-generated answers require an API key.
* **Multi-Tenant Architecture:** Shop ownership, tenant-aware data access, and database-level isolation design.
* **Dual Persistence:** Local JSON storage for development and Supabase PostgreSQL integration.

## Tech Stack

* Next.js App Router
* React and TypeScript
* Tailwind CSS
* Supabase PostgreSQL and SQL
* REST API routes
* Vitest
* ESLint

## Run Locally

Prerequisites: Node.js and npm.

```bash
git clone https://github.com/rashi-agarwal921/stocksathi-ai.git
cd stocksathi-ai
npm install
```

Create a local environment file:

```bash
copy .env.example .env.local
```

Start the development server:

```bash
npm run dev
```

Open http://localhost:3000.

The app supports local development mode without cloud credentials. Supabase and AI features require their respective configuration.

## Verification

```bash
npm run typecheck
npm test
npm run lint
npm run build
```

## Security Notes

* Environment files and local data are excluded from Git.
* Server-side secrets must never be exposed in client-side code.
* Production deployment requires correct authentication, database configuration, and tenant-isolation verification.

## Project Repository

[GitHub — StockSathi AI](https://github.com/rashi-agarwal921/stocksathi-ai)

*Built as a portfolio project to demonstrate full-stack development, inventory workflows, point-of-sale billing, and database design.*
