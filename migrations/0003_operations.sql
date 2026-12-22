CREATE TABLE app_settings (id TEXT PRIMARY KEY, payload TEXT NOT NULL);
CREATE TABLE category_overrides (id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, payload TEXT NOT NULL);
CREATE TABLE inventory_movements (id TEXT PRIMARY KEY, product_id TEXT NOT NULL REFERENCES inventory(product_id), quantity_change INTEGER NOT NULL, previous_stock INTEGER NOT NULL, new_stock INTEGER NOT NULL, reason TEXT NOT NULL, actor_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX movements_created ON inventory_movements(created_at);
