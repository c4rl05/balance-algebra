-- The shared progress: a single row. Apply with:
--   npx wrangler d1 execute balance-algebra --remote --file tools/schema.sql
CREATE TABLE IF NOT EXISTS progress (
  id        INTEGER PRIMARY KEY CHECK (id = 1),
  code_hash TEXT,
  rev       INTEGER NOT NULL DEFAULT 0,
  data      TEXT,
  updated   INTEGER NOT NULL DEFAULT 0
);
