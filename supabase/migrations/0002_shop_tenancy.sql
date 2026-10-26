-- ============================================================================
-- StockSathi AI — Migration 0002: Multi-Tenant Shop Tenancy & RLS Enforcement
-- ============================================================================
-- IMPORTANT NOTICE:
-- 1. This migration establishes tenant partitioning with a dedicated `shops` table.
-- 2. `shop_id` columns are created as NULLABLE to strictly protect existing historical
--    data and transactions from breaking or failing foreign-key constraints.
-- 3. Historical unowned records are NOT automatically claimed by any arbitrary user.
--    Assigning legacy demo records to a real user requires an explicit authorized procedure.
-- 4. Applying this SQL schema alone DOES NOT secure the application until the server
--    route handlers authenticate users and pass the caller's JWT/session instead of
--    unconditionally executing as the superuser `service_role`.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Create Dedicated Shops Table linked to Supabase Auth
-- ----------------------------------------------------------------------------
create table if not exists public.shops (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shops_owner_idx on public.shops (owner_id);

alter table public.shops enable row level security;

-- ----------------------------------------------------------------------------
-- 2. Add Nullable shop_id to Persisted Tables & Composite Constraints
-- ----------------------------------------------------------------------------

-- Products: Drop global unique constraint on sku so each shop can manage its own SKUs
alter table public.products drop constraint if exists products_sku_key;
alter table public.products add column if not exists shop_id uuid references public.shops(id) on delete cascade;
create index if not exists products_shop_idx on public.products (shop_id);

-- Add unique composite constraint for SKU per shop (while preserving global sku uniqueness for legacy nulls)
create unique index if not exists products_shop_sku_unique_idx on public.products (shop_id, sku) where shop_id is not null;
create unique index if not exists products_legacy_sku_unique_idx on public.products (sku) where shop_id is null;

-- Offers
alter table public.offers add column if not exists shop_id uuid references public.shops(id) on delete cascade;
create index if not exists offers_shop_idx on public.offers (shop_id);

-- Sales: Drop global unique constraint on invoice_number so each shop generates its own invoice sequence
alter table public.sales drop constraint if exists sales_invoice_number_key;
alter table public.sales add column if not exists shop_id uuid references public.shops(id) on delete cascade;
create index if not exists sales_shop_idx on public.sales (shop_id);
create unique index if not exists sales_shop_invoice_unique_idx on public.sales (shop_id, invoice_number) where shop_id is not null;
create unique index if not exists sales_legacy_invoice_unique_idx on public.sales (invoice_number) where shop_id is null;

-- Sale Items
alter table public.sale_items add column if not exists shop_id uuid references public.shops(id) on delete cascade;
create index if not exists sale_items_shop_idx on public.sale_items (shop_id);

-- Inventory Movements
alter table public.inventory_movements add column if not exists shop_id uuid references public.shops(id) on delete cascade;
create index if not exists movements_shop_idx on public.inventory_movements (shop_id);

-- Store Settings
alter table public.store_settings add column if not exists shop_id uuid references public.shops(id) on delete cascade;
-- Ensure id has a default sequence if not already present
create sequence if not exists public.store_settings_id_seq;
alter table public.store_settings alter column id set default nextval('public.store_settings_id_seq');
create unique index if not exists store_settings_shop_unique_idx on public.store_settings (shop_id) where shop_id is not null;

-- ----------------------------------------------------------------------------
-- 3. Tenant Context Helper Function
-- ----------------------------------------------------------------------------
-- Resolves the authenticated caller's shop ID from auth.uid().
-- Returns NULL if the caller is unauthenticated or has not created a shop yet.
create or replace function public.current_user_shop_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.shops where owner_id = auth.uid() limit 1;
$$;

revoke all on function public.current_user_shop_id() from public;
grant execute on function public.current_user_shop_id() to authenticated, service_role;

-- ----------------------------------------------------------------------------
-- 4. Restrictive Row Level Security (RLS) Policies
-- ----------------------------------------------------------------------------
-- Drop legacy open policies from 0001_init.sql
drop policy if exists products_read on public.products;
drop policy if exists offers_read on public.offers;
drop policy if exists sales_read on public.sales;
drop policy if exists sale_items_read on public.sale_items;
drop policy if exists movements_read on public.inventory_movements;
drop policy if exists settings_read on public.store_settings;

-- Shops RLS
create policy shops_tenant_select on public.shops
  for select to authenticated
  using (owner_id = auth.uid());

create policy shops_tenant_insert on public.shops
  for insert to authenticated
  with check (owner_id = auth.uid());

create policy shops_tenant_update on public.shops
  for update to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- Products RLS
create policy products_tenant_select on public.products
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

create policy products_tenant_insert on public.products
  for insert to authenticated
  with check (shop_id = public.current_user_shop_id());

create policy products_tenant_update on public.products
  for update to authenticated
  using (shop_id = public.current_user_shop_id())
  with check (shop_id = public.current_user_shop_id());

create policy products_tenant_delete on public.products
  for delete to authenticated
  using (shop_id = public.current_user_shop_id());

-- Offers RLS
create policy offers_tenant_select on public.offers
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

create policy offers_tenant_all on public.offers
  for all to authenticated
  using (shop_id = public.current_user_shop_id())
  with check (shop_id = public.current_user_shop_id());

-- Sales RLS
create policy sales_tenant_select on public.sales
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

-- Sale Items RLS
create policy sale_items_tenant_select on public.sale_items
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

-- Inventory Movements RLS
create policy movements_tenant_select on public.inventory_movements
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

-- Store Settings RLS
create policy settings_tenant_select on public.store_settings
  for select to authenticated
  using (shop_id = public.current_user_shop_id());

create policy settings_tenant_all on public.store_settings
  for all to authenticated
  using (shop_id = public.current_user_shop_id())
  with check (shop_id = public.current_user_shop_id());

-- ----------------------------------------------------------------------------
-- 5. Hardened SECURITY DEFINER RPCs (Preventing Cross-Shop Impersonation)
-- ----------------------------------------------------------------------------

-- A. create_product_with_opening_stock
create or replace function public.create_product_with_opening_stock(
  p_name text,
  p_sku text,
  p_barcode text,
  p_category text,
  p_unit text,
  p_purchase_price numeric,
  p_selling_price numeric,
  p_current_stock numeric,
  p_min_stock numeric,
  p_expiry_date date
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop_id uuid := public.current_user_shop_id();
  v_id uuid;
begin
  if v_shop_id is null then
    raise exception 'UNAUTHENTICATED: Caller does not possess a registered shop context';
  end if;

  insert into products (
    shop_id, name, sku, barcode, category, unit, purchase_price, selling_price, current_stock, min_stock, expiry_date
  ) values (
    v_shop_id, p_name, upper(p_sku), p_barcode, p_category, p_unit, p_purchase_price, p_selling_price, p_current_stock, p_min_stock, p_expiry_date
  ) returning id into v_id;

  if p_current_stock > 0 then
    insert into inventory_movements (shop_id, product_id, type, quantity_delta, reason)
    values (v_shop_id, v_id, 'purchase', p_current_stock, 'Opening stock');
  end if;

  return v_id;
end;
$$;

-- B. adjust_stock
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_type text,
  p_quantity numeric,
  p_reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop_id uuid := public.current_user_shop_id();
begin
  if v_shop_id is null then
    raise exception 'UNAUTHENTICATED: Caller does not possess a registered shop context';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'INVALID_ADJUSTMENT: reason required';
  end if;
  if p_quantity = 0 then
    raise exception 'INVALID_QUANTITY: quantity cannot be zero';
  end if;

  -- Strictly enforce that the product belongs to the caller's shop
  update products
  set current_stock = current_stock + p_quantity, updated_at = now()
  where id = p_product_id and shop_id = v_shop_id;

  if not found then
    raise exception 'PRODUCT_NOT_FOUND: Product does not exist or does not belong to your shop';
  end if;

  insert into inventory_movements (shop_id, product_id, type, quantity_delta, reason)
  values (v_shop_id, p_product_id, p_type, p_quantity, p_reason);
end;
$$;

-- C. finalize_sale
create or replace function public.finalize_sale(
  p_idempotency_key text,
  p_items jsonb,
  p_offer_id uuid,
  p_bill_discount_type text,
  p_bill_discount_value numeric,
  p_expected_total numeric
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop_id uuid := public.current_user_shop_id();
  v_existing sales%rowtype;
  v_sale_id uuid := gen_random_uuid();
  v_invoice text;
  v_seq integer;
  v_subtotal numeric := 0;
  v_offer_discount numeric := 0;
  v_bill_discount numeric := 0;
  v_total numeric := 0;
  v_offer offers%rowtype;
  v_item jsonb;
  v_product products%rowtype;
  v_qty numeric;
  v_line_subtotal numeric;
  v_matching_subtotal numeric := 0;
  v_free numeric;
  v_group numeric;
  v_allocated numeric := 0;
  v_share numeric;
  v_index integer := 0;
  v_count integer;
  v_stamp text := to_char(timezone('utc', now()), 'YYYYMMDD');
begin
  if v_shop_id is null then
    raise exception 'UNAUTHENTICATED: Caller does not possess a registered shop context';
  end if;

  select * into v_existing from sales where idempotency_key = p_idempotency_key and shop_id = v_shop_id;
  if found then
    return jsonb_build_object('sale_id', v_existing.id, 'replayed', true);
  end if;

  if p_items is null or jsonb_array_length(p_items) = 0 then
    raise exception 'EMPTY_CART';
  end if;

  create temporary table if not exists tmp_lines (
    product_id uuid,
    name text,
    sku text,
    unit_price numeric,
    purchase_price numeric,
    quantity numeric,
    line_subtotal numeric,
    line_discount numeric default 0,
    line_total numeric
  ) on commit drop;
  delete from tmp_lines where true;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty is null or v_qty <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;

    -- Lock and verify product strictly within the caller's shop
    select * into v_product from products
    where id = (v_item->>'productId')::uuid and shop_id = v_shop_id for update;

    if not found or v_product.status <> 'active' then
      raise exception 'PRODUCT_UNAVAILABLE';
    end if;
    if v_product.current_stock < v_qty then
      raise exception 'INSUFFICIENT_STOCK: % has only % available', v_product.name, v_product.current_stock;
    end if;
    v_line_subtotal := round(v_product.selling_price * v_qty, 2);
    insert into tmp_lines(product_id, name, sku, unit_price, purchase_price, quantity, line_subtotal, line_total)
    values (v_product.id, v_product.name, v_product.sku, v_product.selling_price, v_product.purchase_price, v_qty, v_line_subtotal, v_line_subtotal);
    v_subtotal := v_subtotal + v_line_subtotal;
  end loop;

  if p_offer_id is not null then
    -- Verify offer strictly within the caller's shop and active
    select * into v_offer from offers
    where id = p_offer_id
      and shop_id = v_shop_id
      and active = true
      and now() between starts_at and ends_at;

    if not found then
      raise exception 'OFFER_NOT_ELIGIBLE: Selected offer is inactive or outside its date range';
    end if;
    if v_offer.min_purchase is not null and v_subtotal < v_offer.min_purchase then
      raise exception 'OFFER_NOT_ELIGIBLE: Cart total does not meet minimum purchase';
    end if;

    if v_offer.type = 'percentage' then
      if v_offer.applies_to_product_id is null then
        v_matching_subtotal := v_subtotal;
      else
        select coalesce(sum(line_subtotal),0) into v_matching_subtotal from tmp_lines where product_id = v_offer.applies_to_product_id;
      end if;
      v_offer_discount := round(v_matching_subtotal * (v_offer.percent_off / 100.0), 2);
    elsif v_offer.type = 'fixed' then
      if v_offer.applies_to_product_id is null then
        v_matching_subtotal := v_subtotal;
      else
        select coalesce(sum(line_subtotal),0) into v_matching_subtotal from tmp_lines where product_id = v_offer.applies_to_product_id;
      end if;
      v_offer_discount := round(least(v_offer.amount_off, v_matching_subtotal), 2);
    elsif v_offer.type = 'buy_x_get_y' then
      v_group := v_offer.buy_qty + v_offer.get_qty;
      for v_product in select p.* from products p join tmp_lines l on l.product_id = p.id where p.id = v_offer.applies_to_product_id
      loop
        select quantity into v_qty from tmp_lines where product_id = v_product.id;
        v_free := floor(v_qty / v_group) * v_offer.get_qty;
        v_offer_discount := v_offer_discount + round(v_free * v_product.selling_price, 2);
      end loop;
    end if;

    if v_offer_discount <= 0 then
      raise exception 'OFFER_NOT_ELIGIBLE: Offer does not apply to this cart';
    end if;

    -- Allocate discount across lines
    select count(*) into v_count from tmp_lines;
    for v_item in select jsonb_build_object('product_id', product_id, 'line_subtotal', line_subtotal) from tmp_lines
    loop
      v_index := v_index + 1;
      if v_index = v_count then
        v_share := v_offer_discount - v_allocated;
      else
        v_share := round(v_offer_discount * ((v_item->>'line_subtotal')::numeric / v_subtotal), 2);
        v_allocated := v_allocated + v_share;
      end if;
      update tmp_lines
      set line_discount = v_share, line_total = line_subtotal - v_share
      where product_id = (v_item->>'product_id')::uuid;
    end loop;
  end if;

  if p_bill_discount_type = 'percent' and p_bill_discount_value > 0 then
    if p_bill_discount_value > 100 then
      raise exception 'INVALID_DISCOUNT';
    end if;
    v_bill_discount := round((v_subtotal - v_offer_discount) * (p_bill_discount_value / 100.0), 2);
  elsif p_bill_discount_type = 'fixed' and p_bill_discount_value > 0 then
    if p_bill_discount_value > (v_subtotal - v_offer_discount) then
      raise exception 'INVALID_DISCOUNT';
    end if;
    v_bill_discount := round(p_bill_discount_value, 2);
  end if;

  v_total := round(v_subtotal - v_offer_discount - v_bill_discount, 2);
  if abs(v_total - p_expected_total) > 0.05 then
    raise exception 'TOTAL_MISMATCH: server computed % expected %', v_total, p_expected_total;
  end if;

  -- Generate invoice scoped to this shop and date
  select coalesce(max(substring(invoice_number from 13 for 4)::integer), 0) + 1 into v_seq
  from sales
  where shop_id = v_shop_id and invoice_number like 'SS-' || v_stamp || '-%';

  v_invoice := 'SS-' || v_stamp || '-' || lpad(v_seq::text, 4, '0');

  insert into sales (
    id, shop_id, invoice_number, idempotency_key, status, subtotal, offer_discount, bill_discount, total,
    offer_id, offer_name_snapshot, bill_discount_type, bill_discount_value
  ) values (
    v_sale_id, v_shop_id, v_invoice, p_idempotency_key, 'finalized', v_subtotal, v_offer_discount, v_bill_discount, v_total,
    v_offer.id, v_offer.name, coalesce(p_bill_discount_type, 'none'), coalesce(p_bill_discount_value, 0)
  );

  insert into sale_items (
    shop_id, sale_id, product_id, product_name_snapshot, sku_snapshot, unit_price_snapshot, purchase_price_snapshot,
    quantity, line_discount, line_total
  )
  select v_shop_id, v_sale_id, product_id, name, sku, unit_price, purchase_price, quantity, line_discount, line_total
  from tmp_lines;

  -- Deduct inventory and record movements
  for v_item in select jsonb_build_object('product_id', product_id, 'quantity', quantity) from tmp_lines
  loop
    update products
    set current_stock = current_stock - (v_item->>'quantity')::numeric, updated_at = now()
    where id = (v_item->>'product_id')::uuid and shop_id = v_shop_id;

    insert into inventory_movements (shop_id, product_id, type, quantity_delta, reason, reference_sale_id)
    values (v_shop_id, (v_item->>'product_id')::uuid, 'sale', -((v_item->>'quantity')::numeric), 'Sale ' || v_invoice, v_sale_id);
  end loop;

  return jsonb_build_object('sale_id', v_sale_id, 'replayed', false);
end;
$$;

-- D. return_sale_items
create or replace function public.return_sale_items(
  p_sale_id uuid,
  p_items jsonb,
  p_reason text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_shop_id uuid := public.current_user_shop_id();
  v_item jsonb;
  v_sold numeric;
  v_returned numeric;
  v_qty numeric;
  v_product_id uuid;
begin
  if v_shop_id is null then
    raise exception 'UNAUTHENTICATED: Caller does not possess a registered shop context';
  end if;

  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'INVALID_ADJUSTMENT: reason required';
  end if;

  -- Verify sale exists and belongs to the caller's shop
  if not exists (select 1 from sales where id = p_sale_id and shop_id = v_shop_id and status = 'finalized') then
    raise exception 'SALE_NOT_FOUND: Sale does not exist or does not belong to your shop';
  end if;

  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;

    select quantity into v_sold from sale_items
    where sale_id = p_sale_id and product_id = v_product_id and shop_id = v_shop_id;

    if not found then
      raise exception 'INVALID_RETURN: Item was not part of this bill';
    end if;

    select coalesce(sum(quantity_delta),0) into v_returned
    from inventory_movements
    where reference_sale_id = p_sale_id and type = 'return' and product_id = v_product_id and shop_id = v_shop_id;

    if v_returned + v_qty > v_sold then
      raise exception 'INVALID_RETURN: Returned quantity exceeds sold quantity';
    end if;

    update products
    set current_stock = current_stock + v_qty, updated_at = now()
    where id = v_product_id and shop_id = v_shop_id;

    insert into inventory_movements (shop_id, product_id, type, quantity_delta, reason, reference_sale_id)
    values (v_shop_id, v_product_id, 'return', v_qty, p_reason, p_sale_id);
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- 6. Function Permissions & Grants
-- ----------------------------------------------------------------------------
revoke all on function public.finalize_sale(text, jsonb, uuid, text, numeric, numeric) from public;
revoke all on function public.adjust_stock(uuid, text, numeric, text) from public;
revoke all on function public.return_sale_items(uuid, jsonb, text) from public;
revoke all on function public.create_product_with_opening_stock(text, text, text, text, text, numeric, numeric, numeric, numeric, date) from public;

grant execute on function public.finalize_sale(text, jsonb, uuid, text, numeric, numeric) to authenticated, service_role;
grant execute on function public.adjust_stock(uuid, text, numeric, text) to authenticated, service_role;
grant execute on function public.return_sale_items(uuid, jsonb, text) to authenticated, service_role;
grant execute on function public.create_product_with_opening_stock(text, text, text, text, text, numeric, numeric, numeric, numeric, date) to authenticated, service_role;
