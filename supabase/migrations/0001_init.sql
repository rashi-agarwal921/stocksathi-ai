create extension if not exists pgcrypto;

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  sku text not null unique,
  barcode text,
  category text not null,
  unit text not null check (unit in ('kg','g','l','ml','pcs','pack','dozen')),
  purchase_price numeric(12,2) not null check (purchase_price >= 0),
  selling_price numeric(12,2) not null check (selling_price >= 0),
  current_stock numeric(12,3) not null check (current_stock >= 0),
  min_stock numeric(12,3) not null check (min_stock >= 0),
  expiry_date date,
  status text not null default 'active' check (status in ('active','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.offers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text not null check (type in ('percentage','fixed','buy_x_get_y')),
  percent_off numeric(6,2),
  amount_off numeric(12,2),
  buy_qty integer,
  get_qty integer,
  applies_to_product_id uuid references public.products(id),
  min_purchase numeric(12,2),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  active boolean not null default true,
  stackable boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  invoice_number text not null unique,
  idempotency_key text not null unique,
  status text not null check (status in ('finalized','cancelled')),
  subtotal numeric(12,2) not null,
  offer_discount numeric(12,2) not null default 0,
  bill_discount numeric(12,2) not null default 0,
  total numeric(12,2) not null check (total >= 0),
  offer_id uuid references public.offers(id),
  offer_name_snapshot text,
  bill_discount_type text not null default 'none',
  bill_discount_value numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales(id) on delete restrict,
  product_id uuid not null references public.products(id),
  product_name_snapshot text not null,
  sku_snapshot text not null,
  unit_price_snapshot numeric(12,2) not null,
  purchase_price_snapshot numeric(12,2) not null,
  quantity numeric(12,3) not null check (quantity > 0),
  line_discount numeric(12,2) not null default 0,
  line_total numeric(12,2) not null
);

create table if not exists public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id),
  type text not null check (type in ('purchase','sale','return','adjustment')),
  quantity_delta numeric(12,3) not null,
  reason text not null,
  reference_sale_id uuid references public.sales(id),
  created_at timestamptz not null default now()
);

create table if not exists public.store_settings (
  id integer primary key,
  store_name text not null,
  address text not null default '',
  phone text not null default '',
  gstin text not null default '',
  updated_at timestamptz not null default now()
);

create index if not exists products_sku_idx on public.products (sku);
create index if not exists products_status_idx on public.products (status);
create index if not exists sales_created_at_idx on public.sales (created_at desc);
create index if not exists sale_items_sale_id_idx on public.sale_items (sale_id);
create index if not exists movements_product_idx on public.inventory_movements (product_id, created_at desc);
create index if not exists offers_active_idx on public.offers (active, starts_at, ends_at);

alter table public.products enable row level security;
alter table public.offers enable row level security;
alter table public.sales enable row level security;
alter table public.sale_items enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.store_settings enable row level security;

-- Least privilege: authenticated users can read operational data.
-- Mutations are performed by the service role from Next.js route handlers.
create policy products_read on public.products for select to authenticated using (true);
create policy offers_read on public.offers for select to authenticated using (true);
create policy sales_read on public.sales for select to authenticated using (true);
create policy sale_items_read on public.sale_items for select to authenticated using (true);
create policy movements_read on public.inventory_movements for select to authenticated using (true);
create policy settings_read on public.store_settings for select to authenticated using (true);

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
  v_id uuid;
begin
  insert into products (
    name, sku, barcode, category, unit, purchase_price, selling_price, current_stock, min_stock, expiry_date
  ) values (
    p_name, upper(p_sku), p_barcode, p_category, p_unit, p_purchase_price, p_selling_price, p_current_stock, p_min_stock, p_expiry_date
  ) returning id into v_id;

  if p_current_stock > 0 then
    insert into inventory_movements (product_id, type, quantity_delta, reason)
    values (v_id, 'purchase', p_current_stock, 'Opening stock');
  end if;
  return v_id;
end;
$$;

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
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'INVALID_ADJUSTMENT: reason required';
  end if;
  if p_quantity = 0 then
    raise exception 'INVALID_QUANTITY: quantity cannot be zero';
  end if;

  update products
  set current_stock = current_stock + p_quantity, updated_at = now()
  where id = p_product_id;

  if not found then
    raise exception 'PRODUCT_NOT_FOUND';
  end if;

  insert into inventory_movements (product_id, type, quantity_delta, reason)
  values (p_product_id, p_type, p_quantity, p_reason);
end;
$$;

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
  select * into v_existing from sales where idempotency_key = p_idempotency_key;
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
    select * into v_product from products where id = (v_item->>'productId')::uuid for update;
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
    select * into v_offer from offers where id = p_offer_id;
    if not found or v_offer.active is not true or now() < v_offer.starts_at or now() > v_offer.ends_at then
      raise exception 'OFFER_NOT_ELIGIBLE';
    end if;
    if v_offer.min_purchase is not null and v_subtotal < v_offer.min_purchase then
      raise exception 'OFFER_NOT_ELIGIBLE';
    end if;
    select coalesce(sum(line_subtotal),0) into v_matching_subtotal
    from tmp_lines
    where v_offer.applies_to_product_id is null or product_id = v_offer.applies_to_product_id;

    if v_offer.type = 'percentage' then
      v_offer_discount := round(v_matching_subtotal * coalesce(v_offer.percent_off,0) / 100, 2);
    elsif v_offer.type = 'fixed' then
      v_offer_discount := least(coalesce(v_offer.amount_off,0), v_matching_subtotal);
    else
      v_group := coalesce(v_offer.buy_qty,0) + coalesce(v_offer.get_qty,0);
      for v_item in select to_jsonb(t) from tmp_lines t
      loop
        if v_offer.applies_to_product_id is null or (v_item->>'product_id')::uuid = v_offer.applies_to_product_id then
          v_free := floor((v_item->>'quantity')::numeric / v_group) * coalesce(v_offer.get_qty,0);
          v_offer_discount := v_offer_discount + round(v_free * (v_item->>'unit_price')::numeric, 2);
        end if;
      end loop;
      v_offer_discount := least(v_offer_discount, v_matching_subtotal);
    end if;
    if v_offer_discount <= 0 then
      raise exception 'OFFER_NOT_ELIGIBLE';
    end if;
  end if;

  if p_bill_discount_type = 'percent' then
    if p_bill_discount_value < 0 or p_bill_discount_value > 100 then
      raise exception 'INVALID_DISCOUNT';
    end if;
    v_bill_discount := round((v_subtotal - v_offer_discount) * p_bill_discount_value / 100, 2);
  elsif p_bill_discount_type = 'fixed' then
    if p_bill_discount_value < 0 or p_bill_discount_value > (v_subtotal - v_offer_discount) then
      raise exception 'INVALID_DISCOUNT';
    end if;
    v_bill_discount := round(p_bill_discount_value, 2);
  end if;

  v_total := round(greatest(0, v_subtotal - v_offer_discount - v_bill_discount), 2);
  if p_expected_total is not null and round(p_expected_total, 2) <> v_total then
    raise exception 'TOTAL_MISMATCH';
  end if;

  select count(*) into v_count from tmp_lines;
  for v_product in select * from products where id in (select product_id from tmp_lines)
  loop
    null;
  end loop;

  if v_offer_discount > 0 then
    for v_item in select to_jsonb(t) from tmp_lines t
    loop
      v_index := v_index + 1;
      if v_index = v_count then
        v_share := round(v_offer_discount - v_allocated, 2);
      else
        v_share := round(((v_item->>'line_subtotal')::numeric / v_subtotal) * v_offer_discount, 2);
      end if;
      update tmp_lines
      set line_discount = v_share, line_total = round((v_item->>'line_subtotal')::numeric - v_share, 2)
      where product_id = (v_item->>'product_id')::uuid;
      v_allocated := v_allocated + v_share;
    end loop;
  end if;

  select coalesce(max(substring(invoice_number from 13)::int),0) + 1
    into v_seq
  from sales
  where invoice_number like 'SS-' || v_stamp || '-%';
  v_invoice := 'SS-' || v_stamp || '-' || lpad(v_seq::text, 4, '0');

  insert into sales (
    id, invoice_number, idempotency_key, status, subtotal, offer_discount, bill_discount, total,
    offer_id, offer_name_snapshot, bill_discount_type, bill_discount_value
  ) values (
    v_sale_id, v_invoice, p_idempotency_key, 'finalized', v_subtotal, v_offer_discount, v_bill_discount, v_total,
    p_offer_id, v_offer.name, coalesce(p_bill_discount_type,'none'), coalesce(p_bill_discount_value,0)
  );

  insert into sale_items (
    sale_id, product_id, product_name_snapshot, sku_snapshot, unit_price_snapshot, purchase_price_snapshot, quantity, line_discount, line_total
  )
  select v_sale_id, product_id, name, sku, unit_price, purchase_price, quantity, line_discount, line_total from tmp_lines;

  update products p
  set current_stock = p.current_stock - l.quantity, updated_at = now()
  from tmp_lines l
  where p.id = l.product_id;

  insert into inventory_movements (product_id, type, quantity_delta, reason, reference_sale_id)
  select product_id, 'sale', -quantity, 'Sale ' || v_invoice, v_sale_id from tmp_lines;

  return jsonb_build_object('sale_id', v_sale_id, 'replayed', false);
end;
$$;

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
  v_item jsonb;
  v_sold numeric;
  v_returned numeric;
  v_qty numeric;
  v_product_id uuid;
begin
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'INVALID_ADJUSTMENT: reason required';
  end if;
  if not exists (select 1 from sales where id = p_sale_id and status = 'finalized') then
    raise exception 'SALE_NOT_FOUND';
  end if;
  for v_item in select * from jsonb_array_elements(p_items)
  loop
    v_product_id := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    if v_qty <= 0 then
      raise exception 'INVALID_QUANTITY';
    end if;
    select quantity into v_sold from sale_items where sale_id = p_sale_id and product_id = v_product_id;
    if not found then
      raise exception 'INVALID_RETURN';
    end if;
    select coalesce(sum(quantity_delta),0) into v_returned
    from inventory_movements
    where reference_sale_id = p_sale_id and type = 'return' and product_id = v_product_id;
    if v_returned + v_qty > v_sold then
      raise exception 'INVALID_RETURN';
    end if;
    update products set current_stock = current_stock + v_qty, updated_at = now() where id = v_product_id;
    insert into inventory_movements (product_id, type, quantity_delta, reason, reference_sale_id)
    values (v_product_id, 'return', v_qty, p_reason, p_sale_id);
  end loop;
end;
$$;

revoke all on function public.finalize_sale(text, jsonb, uuid, text, numeric, numeric) from public;
revoke all on function public.adjust_stock(uuid, text, numeric, text) from public;
revoke all on function public.return_sale_items(uuid, jsonb, text) from public;
revoke all on function public.create_product_with_opening_stock(text, text, text, text, text, numeric, numeric, numeric, numeric, date) from public;
grant execute on function public.finalize_sale(text, jsonb, uuid, text, numeric, numeric) to service_role;
grant execute on function public.adjust_stock(uuid, text, numeric, text) to service_role;
grant execute on function public.return_sale_items(uuid, jsonb, text) to service_role;
grant execute on function public.create_product_with_opening_stock(text, text, text, text, text, numeric, numeric, numeric, numeric, date) to service_role;
