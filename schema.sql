CREATE TABLE users (
 id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
 phone TEXT, password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'CUSTOMER', created_at TEXT NOT NULL
);
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE inventory (product_id TEXT PRIMARY KEY, stock INTEGER NOT NULL CHECK(stock >= 0));
CREATE TABLE cart (owner TEXT NOT NULL, product_id TEXT NOT NULL REFERENCES inventory(product_id), quantity INTEGER NOT NULL CHECK(quantity BETWEEN 1 AND 10), PRIMARY KEY(owner,product_id));
CREATE TABLE wishlist (owner TEXT NOT NULL, product_id TEXT NOT NULL REFERENCES inventory(product_id), PRIMARY KEY(owner,product_id));
CREATE TABLE orders (id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, owner TEXT NOT NULL, payload TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX orders_owner ON orders(owner,created_at);
CREATE TABLE order_items (order_id TEXT NOT NULL REFERENCES orders(id), product_id TEXT NOT NULL REFERENCES inventory(product_id), quantity INTEGER NOT NULL CHECK(quantity > 0), PRIMARY KEY(order_id,product_id));
CREATE TRIGGER reserve_stock BEFORE INSERT ON order_items BEGIN
 SELECT CASE WHEN COALESCE((SELECT quantity FROM cart WHERE owner=(SELECT owner FROM orders WHERE id=NEW.order_id) AND product_id=NEW.product_id),0) != NEW.quantity THEN RAISE(ABORT,'Cart changed') END;
 SELECT CASE WHEN (SELECT stock FROM inventory WHERE product_id=NEW.product_id) < NEW.quantity THEN RAISE(ABORT,'Insufficient stock') END;
 UPDATE inventory SET stock=stock-NEW.quantity WHERE product_id=NEW.product_id;
 DELETE FROM cart WHERE owner=(SELECT owner FROM orders WHERE id=NEW.order_id) AND product_id=NEW.product_id;
END;
CREATE TABLE rate_limits (key TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);

