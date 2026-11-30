CREATE TABLE orders (
  id TEXT PRIMARY KEY NOT NULL,
  tracking_hash TEXT NOT NULL,
  category TEXT NOT NULL,
  product TEXT NOT NULL,
  plan TEXT NOT NULL,
  region TEXT NOT NULL,
  email TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received' CHECK (
    status IN ('received', 'reviewing', 'offer_sent', 'processing', 'delivered', 'closed')
  ),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX orders_created_at ON orders (created_at);
