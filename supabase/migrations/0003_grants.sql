-- ============================================================================
-- StockSathi AI — Migration 0003: Grant Table Permissions for Tenant Onboarding
-- ============================================================================
-- PURPOSE:
-- Fix "permission denied for table shops" and "store_settings" during signup / onboarding.
-- In PostgreSQL / Supabase, RLS policies only take effect if the role has basic
-- table-level permissions (GRANT SELECT, INSERT, UPDATE, DELETE).
-- The RLS policies created in Migration 0002:
--   shops_tenant_insert: WITH CHECK (owner_id = auth.uid())
--   shops_tenant_select: USING (owner_id = auth.uid())
--   shops_tenant_update: USING (owner_id = auth.uid())
-- strictly prevent any user from inserting or reading another user's shop.
-- ============================================================================

-- 1. Grant table-level CRUD permissions on shops and store_settings to authenticated and service_role
grant select, insert, update, delete on table public.shops to authenticated, service_role;
grant select, insert, update, delete on table public.store_settings to authenticated, service_role;

-- 2. Grant permissions on products, offers, sales, sale_items, inventory_movements
grant select, insert, update, delete on table public.products to authenticated, service_role;
grant select, insert, update, delete on table public.offers to authenticated, service_role;
grant select, insert, update, delete on table public.sales to authenticated, service_role;
grant select, insert, update, delete on table public.sale_items to authenticated, service_role;
grant select, insert, update, delete on table public.inventory_movements to authenticated, service_role;

-- 3. Ensure sequences (if any) are usable
grant usage, select on all sequences in schema public to authenticated, service_role;
