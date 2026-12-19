import { databaseOptions } from "../lib/database-options.mjs";
import pg from "pg";

const { Pool } = pg;
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) throw new Error("DATABASE_URL is required to migrate site content.");

const pool = new Pool(databaseOptions(databaseUrl));

try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS site_content (
      id TEXT PRIMARY KEY,
      content JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS telegram_users (
      telegram_id BIGINT PRIMARY KEY,
      first_name TEXT NOT NULL,
      last_name TEXT,
      username TEXT,
      language_code TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE TABLE IF NOT EXISTS telegram_orders (
      id UUID PRIMARY KEY,
      telegram_id BIGINT NOT NULL REFERENCES telegram_users(telegram_id),
      wishes TEXT NOT NULL DEFAULT '',
      price_rub INTEGER NOT NULL DEFAULT 490 CHECK (price_rub > 0),
      photo_count INTEGER NOT NULL CHECK (photo_count BETWEEN 1 AND 10),
      consent_at TIMESTAMPTZ NOT NULL,
      consent_version TEXT NOT NULL DEFAULT 'v1',
      status TEXT NOT NULL DEFAULT 'awaiting_confirmation'
        CHECK (status IN ('awaiting_confirmation', 'awaiting_payment', 'paid', 'processing', 'completed', 'cancelled')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

ALTER TABLE telegram_orders ADD COLUMN IF NOT EXISTS price_stars integer CHECK(price_stars > 0);
ALTER TABLE telegram_orders ADD COLUMN IF NOT EXISTS checkout_id text, ADD COLUMN IF NOT EXISTS checkout_at timestamptz;
CREATE TABLE IF NOT EXISTS telegram_payments (
 charge_id text PRIMARY KEY, order_id uuid NOT NULL REFERENCES telegram_orders(id), telegram_id bigint NOT NULL,
 amount integer NOT NULL CHECK(amount > 0), disposition text NOT NULL CHECK(disposition IN ('accepted','refund_pending','refunded')),
 created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.telegram_payments
  ADD COLUMN IF NOT EXISTS client_notified_at timestamptz,
  ADD COLUMN IF NOT EXISTS admin_notified_at timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS telegram_one_accepted_payment ON telegram_payments(order_id) WHERE disposition='accepted';

    ALTER TABLE telegram_orders ADD COLUMN IF NOT EXISTS consent_at TIMESTAMPTZ;


    ALTER TABLE telegram_orders ADD COLUMN IF NOT EXISTS consent_version TEXT NOT NULL DEFAULT 'v1';

    CREATE INDEX IF NOT EXISTS telegram_orders_created_at_idx ON telegram_orders(created_at DESC);
    CREATE INDEX IF NOT EXISTS telegram_orders_user_idx ON telegram_orders(telegram_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS telegram_uploads (
      id UUID PRIMARY KEY,
      telegram_id BIGINT NOT NULL REFERENCES telegram_users(telegram_id) ON DELETE CASCADE,
      storage_key TEXT NOT NULL UNIQUE,
      content_type TEXT NOT NULL CHECK (content_type IN ('image/jpeg', 'image/png', 'image/webp')),
      size_bytes BIGINT NOT NULL CHECK (size_bytes > 0),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      order_id UUID REFERENCES telegram_orders(id) ON DELETE SET NULL
    );

    ALTER TABLE telegram_uploads ADD COLUMN IF NOT EXISTS photo_data BYTEA;
    CREATE INDEX IF NOT EXISTS telegram_uploads_owner_idx ON telegram_uploads(telegram_id, created_at DESC);
  `);
  console.log("Site content table is ready.");
} finally {
  await pool.end();
}
