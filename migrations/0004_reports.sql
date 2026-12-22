CREATE TABLE operational_reports (
 id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES orders(id),
 author_id TEXT NOT NULL REFERENCES users(id), message TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE INDEX operational_reports_order ON operational_reports(order_id,created_at);
