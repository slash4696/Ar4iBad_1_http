import pg from "pg";
if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required");
const pool = new pg.Pool({connectionString:process.env.DATABASE_URL});
try {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS website_orders (
      id uuid PRIMARY KEY,
      email varchar(254) NOT NULL,
      terms_version varchar(40) NOT NULL,
      sandbox boolean NOT NULL,
      shop_id varchar(32) NOT NULL,
      provider_id varchar(36) UNIQUE,
      state varchar(10) NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','paid','canceled')),
      created_at timestamptz NOT NULL DEFAULT now(),
      checked_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS website_orders_created_idx ON website_orders (created_at DESC);
  `);
} finally { await pool.end(); }
