CREATE TABLE IF NOT EXISTS restaurants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  name text NOT NULL,
  logo text NOT NULL DEFAULT '',
  logo_alt text NOT NULL DEFAULT '',
  hero_video text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  landing_heading text NOT NULL DEFAULT '',
  customer_title text NOT NULL DEFAULT '',
  admin_title text NOT NULL DEFAULT '',
  meta_description text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurant_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  category_id text NOT NULL,
  label text NOT NULL,
  image_url text NOT NULL DEFAULT '',
  dark boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS restaurant_table_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid NOT NULL,
  table_no text NOT NULL,
  secret_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid,
  day_date date NOT NULL,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  note text
);

CREATE TABLE IF NOT EXISTS expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  restaurant_id uuid,
  day_date date NOT NULL,
  category text NOT NULL,
  description text NOT NULL DEFAULT '',
  amount decimal NOT NULL,
  payment_type text NOT NULL DEFAULT 'cash',
  staff_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE restaurant_settings ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE products ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE operation_logs ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE day_closures ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE table_groups ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE product_availability ADD COLUMN IF NOT EXISTS restaurant_id uuid;
ALTER TABLE push_subscriptions ADD COLUMN IF NOT EXISTS restaurant_id uuid;

DO $$
DECLARE
  constraint_name text;
BEGIN
  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'day_closures'
    AND c.contype = 'u'
    AND pg_get_constraintdef(c.oid) = 'UNIQUE (day_date)'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE day_closures DROP CONSTRAINT %I', constraint_name);
  END IF;

  SELECT c.conname INTO constraint_name
  FROM pg_constraint c
  JOIN pg_class t ON t.oid = c.conrelid
  JOIN pg_namespace n ON n.oid = t.relnamespace
  WHERE n.nspname = 'public'
    AND t.relname = 'product_availability'
    AND c.contype = 'u'
    AND pg_get_constraintdef(c.oid) = 'UNIQUE (product_key)'
  LIMIT 1;

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE product_availability DROP CONSTRAINT %I', constraint_name);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS restaurants_is_default_idx ON restaurants (is_default);
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_categories_restaurant_id_category_id_key ON restaurant_categories (restaurant_id, category_id);
CREATE INDEX IF NOT EXISTS restaurant_categories_restaurant_id_sort_order_idx ON restaurant_categories (restaurant_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS restaurant_table_keys_restaurant_id_table_no_key ON restaurant_table_keys (restaurant_id, table_no);
CREATE INDEX IF NOT EXISTS restaurant_table_keys_restaurant_id_idx ON restaurant_table_keys (restaurant_id);

CREATE INDEX IF NOT EXISTS restaurant_settings_restaurant_id_idx ON restaurant_settings (restaurant_id);
CREATE INDEX IF NOT EXISTS orders_restaurant_id_status_created_at_idx ON orders (restaurant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS products_restaurant_id_category_idx ON products (restaurant_id, category);
CREATE INDEX IF NOT EXISTS staff_restaurant_id_role_idx ON staff (restaurant_id, role);
CREATE INDEX IF NOT EXISTS operation_logs_restaurant_id_created_at_idx ON operation_logs (restaurant_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS day_closures_restaurant_id_day_date_key ON day_closures (restaurant_id, day_date);
CREATE INDEX IF NOT EXISTS day_closures_day_date_idx ON day_closures (day_date);
CREATE UNIQUE INDEX IF NOT EXISTS daily_sessions_restaurant_id_day_date_key ON daily_sessions (restaurant_id, day_date);
CREATE INDEX IF NOT EXISTS daily_sessions_restaurant_id_day_date_idx ON daily_sessions (restaurant_id, day_date);
CREATE INDEX IF NOT EXISTS expenses_restaurant_id_day_date_created_at_idx ON expenses (restaurant_id, day_date, created_at DESC);
CREATE INDEX IF NOT EXISTS table_groups_restaurant_id_idx ON table_groups (restaurant_id);
CREATE UNIQUE INDEX IF NOT EXISTS product_availability_restaurant_id_product_key_key ON product_availability (restaurant_id, product_key);
CREATE INDEX IF NOT EXISTS product_availability_restaurant_id_idx ON product_availability (restaurant_id);
CREATE INDEX IF NOT EXISTS push_subscriptions_restaurant_id_idx ON push_subscriptions (restaurant_id);
