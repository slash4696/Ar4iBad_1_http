SET LOCAL search_path TO ismagic_preview;
CREATE TABLE IF NOT EXISTS web_orders (
  id uuid PRIMARY KEY,
  owner_hash text NOT NULL UNIQUE,
  source_hash text NOT NULL,
  contact text NOT NULL,
  wishes text NOT NULL,
  photos jsonb NOT NULL,
  consent_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'review' CHECK(status IN ('review','approved','paid','cancelled')),
  attempt uuid NOT NULL DEFAULT gen_random_uuid(),
  payment_id text UNIQUE,
  paid_at timestamptz
);
ALTER TABLE web_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON web_orders FROM PUBLIC, anon, authenticated, ismagic_preview_app;
GRANT SELECT, INSERT, UPDATE ON web_orders TO ismagic_preview_app;
CREATE POLICY web_order_server ON web_orders TO ismagic_preview_app USING (true) WITH CHECK (true);
CREATE INDEX IF NOT EXISTS web_orders_source ON web_orders(source_hash, consent_at);
