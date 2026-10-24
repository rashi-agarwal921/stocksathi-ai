insert into public.store_settings (id, store_name, address, phone, gstin)
values (1, 'StockSathi Demo Store', '12 Market Road, Local Development', '00000 00000', '')
on conflict (id) do nothing;

insert into public.products (
  id, name, sku, barcode, category, unit, purchase_price, selling_price, current_stock, min_stock, expiry_date, status
) values
  ('11111111-1111-4111-8111-111111111111', 'Demo Whole Wheat Atta 5kg', 'DEMO-ATTA-001', '8901000000011', 'Staples', 'pcs', 210, 249, 40, 8, null, 'active'),
  ('22222222-2222-4222-8222-222222222222', 'Demo Basmati Rice 1kg', 'DEMO-RICE-001', '8901000000028', 'Staples', 'kg', 95, 118, 25, 10, null, 'active'),
  ('33333333-3333-4333-8333-333333333333', 'Demo Sunflower Oil 1L', 'DEMO-OIL-001', '8901000000035', 'Oils', 'pcs', 128, 149, 18, 6, current_date + 120, 'active'),
  ('44444444-4444-4444-8444-444444444444', 'Demo Toned Milk 500ml', 'DEMO-MILK-001', '8901000000042', 'Dairy', 'pcs', 24, 28, 36, 12, current_date + 4, 'active'),
  ('55555555-5555-4555-8555-555555555555', 'Demo Sugar 1kg', 'DEMO-SUGAR-001', '8901000000059', 'Staples', 'kg', 42, 49, 50, 15, null, 'active'),
  ('66666666-6666-4666-8666-666666666666', 'Demo Iodized Salt 1kg', 'DEMO-SALT-001', '8901000000066', 'Staples', 'pcs', 18, 24, 60, 20, null, 'active'),
  ('77777777-7777-4777-8777-777777777777', 'Demo Masala Tea 250g', 'DEMO-TEA-001', '8901000000073', 'Beverages', 'pcs', 88, 115, 14, 6, current_date + 200, 'active'),
  ('88888888-8888-4888-8888-888888888888', 'Demo Bath Soap 100g', 'DEMO-SOAP-001', '8901000000080', 'Personal Care', 'pcs', 22, 35, 3, 10, null, 'active'),
  ('99999999-9999-4999-8999-999999999999', 'Demo Whole Wheat Bread', 'DEMO-BREAD-001', '8901000000097', 'Bakery', 'pcs', 32, 45, 8, 4, current_date + 2, 'active'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Demo Toor Dal 1kg', 'DEMO-LENTIL-001', '8901000000103', 'Pulses', 'kg', 118, 142, 22, 8, null, 'active')
on conflict (sku) do nothing;

insert into public.offers (
  id, name, type, percent_off, amount_off, buy_qty, get_qty, applies_to_product_id, min_purchase, starts_at, ends_at, active, stackable
) values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'Demo 10% off staples cart', 'percentage', 10, null, null, null, null, 200, now() - interval '7 days', now() + interval '30 days', true, false),
  ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'Demo Buy 2 Get 1 Milk', 'buy_x_get_y', null, null, 2, 1, '44444444-4444-4444-8444-444444444444', null, now() - interval '2 days', now() + interval '14 days', true, false),
  ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Demo ₹20 off oil', 'fixed', null, 20, null, null, '33333333-3333-4333-8333-333333333333', 149, now() - interval '1 day', now() + interval '21 days', true, false)
on conflict (id) do nothing;
