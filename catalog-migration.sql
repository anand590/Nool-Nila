CREATE TABLE media (id TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE product_overrides (
 id TEXT PRIMARY KEY REFERENCES inventory(product_id), slug TEXT NOT NULL UNIQUE,
 sku TEXT NOT NULL UNIQUE, payload TEXT NOT NULL
);
