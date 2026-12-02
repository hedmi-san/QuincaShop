-- =====================================================================
-- 002_offline_clients_returns_refunds.sql
-- Adds B2B/INDIVIDUAL client typing, ACTIVATE_ACCOUNT token purpose,
-- post-delivery order returns, and client refunds.
-- =====================================================================

-- 1. Clients: support B2B merchants and regular INDIVIDUAL clients
ALTER TABLE clients
  ADD COLUMN IF NOT EXISTS client_type VARCHAR(12) NOT NULL DEFAULT 'B2B';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'clients_client_type_check'
  ) THEN
    ALTER TABLE clients
      ADD CONSTRAINT clients_client_type_check
      CHECK (client_type IN ('B2B', 'INDIVIDUAL'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_clients_type ON clients(client_type);
CREATE INDEX IF NOT EXISTS idx_clients_balance ON clients(current_balance);

-- 2. Email tokens: extend purpose check to support staff-initiated online activation
DO $$
DECLARE
  constraint_name TEXT;
BEGIN
  SELECT conname INTO constraint_name
  FROM pg_constraint
  WHERE conrelid = 'email_tokens'::regclass
    AND contype = 'c'
    AND pg_get_constraintdef(oid) LIKE '%purpose%';

  IF constraint_name IS NOT NULL THEN
    EXECUTE format('ALTER TABLE email_tokens DROP CONSTRAINT %I', constraint_name);
  END IF;

  ALTER TABLE email_tokens
    ADD CONSTRAINT email_tokens_purpose_check
    CHECK (purpose IN ('VERIFY_EMAIL', 'RESET_PASSWORD', 'ACTIVATE_ACCOUNT'));
END $$;

-- 3. Order Returns (full & partial post-delivery returns)
CREATE TABLE IF NOT EXISTS order_returns (
  id SERIAL PRIMARY KEY,
  return_number VARCHAR(30) NOT NULL UNIQUE,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  client_id INTEGER NOT NULL REFERENCES clients(id),
  settlement_mode VARCHAR(15) NOT NULL CHECK (settlement_mode IN ('CREDIT_NOTE', 'REFUND')),
  total_ht NUMERIC(14,2) NOT NULL CHECK (total_ht >= 0),
  total_tva NUMERIC(14,2) NOT NULL CHECK (total_tva >= 0),
  total_ttc NUMERIC(14,2) NOT NULL CHECK (total_ttc >= 0),
  reason TEXT NOT NULL,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS order_return_items (
  id SERIAL PRIMARY KEY,
  return_id INTEGER NOT NULL REFERENCES order_returns(id) ON DELETE CASCADE,
  order_item_id INTEGER NOT NULL REFERENCES order_items(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  product_name VARCHAR(255) NOT NULL,
  reference VARCHAR(50) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(14,2) NOT NULL,
  purchase_price_snapshot NUMERIC(14,2) NOT NULL DEFAULT 0,
  tva NUMERIC(5,2) NOT NULL,
  restock BOOLEAN NOT NULL DEFAULT TRUE,
  condition VARCHAR(15) NOT NULL DEFAULT 'GOOD' CHECK (condition IN ('GOOD', 'DEFECTIVE'))
);

CREATE INDEX IF NOT EXISTS idx_order_returns_order ON order_returns(order_id);
CREATE INDEX IF NOT EXISTS idx_order_returns_client ON order_returns(client_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_order_return_items_return ON order_return_items(return_id);
CREATE INDEX IF NOT EXISTS idx_order_return_items_order_item ON order_return_items(order_item_id);

-- 4. Client Refunds (cash / check / transfer payouts to clients)
CREATE TABLE IF NOT EXISTS client_refunds (
  id SERIAL PRIMARY KEY,
  refund_number VARCHAR(30) NOT NULL UNIQUE,
  client_id INTEGER NOT NULL REFERENCES clients(id),
  return_id INTEGER REFERENCES order_returns(id),
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  method VARCHAR(10) NOT NULL CHECK (method IN ('CASH', 'CHECK', 'TRANSFER')),
  reference TEXT,
  reason TEXT NOT NULL,
  refund_date DATE NOT NULL DEFAULT CURRENT_DATE,
  created_by INTEGER NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_client_refunds_client ON client_refunds(client_id, refund_date DESC);
CREATE INDEX IF NOT EXISTS idx_client_refunds_return ON client_refunds(return_id);

-- 5. Record migration
INSERT INTO schema_migrations(version)
VALUES ('002_offline_clients_returns_refunds')
ON CONFLICT DO NOTHING;
