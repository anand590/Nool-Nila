CREATE TABLE IF NOT EXISTS shop_referrals(customer TEXT PRIMARY KEY, referrer TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shop_redemptions(order_id TEXT PRIMARY KEY,customer TEXT NOT NULL,points INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS shop_reviews(product TEXT NOT NULL,author TEXT NOT NULL,stars INTEGER NOT NULL,comment TEXT NOT NULL,created TEXT NOT NULL,PRIMARY KEY(product,author));
CREATE TABLE IF NOT EXISTS shop_alerts(product TEXT NOT NULL,subscriber TEXT NOT NULL,PRIMARY KEY(product,subscriber));
CREATE TABLE IF NOT EXISTS shop_purchases(id TEXT PRIMARY KEY,product TEXT NOT NULL,supplier TEXT NOT NULL,units INTEGER NOT NULL,cost INTEGER NOT NULL,created TEXT NOT NULL,actor TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shop_shifts(id TEXT PRIMARY KEY,actor TEXT NOT NULL,started TEXT NOT NULL,ended TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_shift ON shop_shifts(actor) WHERE ended IS NULL;
CREATE TABLE IF NOT EXISTS shop_factors(actor TEXT PRIMARY KEY,secret TEXT NOT NULL,last_step INTEGER NOT NULL,recovery TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shop_payments(reference TEXT PRIMARY KEY,order_id TEXT UNIQUE NOT NULL,actor TEXT NOT NULL,created TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS shop_baskets(owner TEXT PRIMARY KEY,changed TEXT NOT NULL);
CREATE TRIGGER IF NOT EXISTS basket_insert AFTER INSERT ON cart BEGIN INSERT INTO shop_baskets VALUES(NEW.owner,datetime('now')) ON CONFLICT(owner) DO UPDATE SET changed=excluded.changed; END;
CREATE TRIGGER IF NOT EXISTS basket_update AFTER UPDATE ON cart BEGIN INSERT INTO shop_baskets VALUES(NEW.owner,datetime('now')) ON CONFLICT(owner) DO UPDATE SET changed=excluded.changed; END;
CREATE TRIGGER IF NOT EXISTS stock_alert AFTER UPDATE OF stock ON inventory WHEN OLD.stock=0 AND NEW.stock>0 BEGIN
INSERT INTO notifications(id,user_id,category,priority,message,created_at) SELECT lower(hex(randomblob(16))),subscriber,'stock','normal','Back in stock: '||COALESCE((SELECT json_extract(payload,'$.name') FROM product_overrides WHERE id=NEW.product_id),NEW.product_id),strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM shop_alerts WHERE product=NEW.product_id;
DELETE FROM shop_alerts WHERE product=NEW.product_id;
END;
CREATE VIEW IF NOT EXISTS shop_balance AS
WITH paid AS (SELECT substr(owner,3) customer,CAST(json_extract(payload,'$.totalPaise')/10000 AS INTEGER) earned FROM orders WHERE owner LIKE 'u:%' AND json_extract(payload,'$.paymentStatus')='PAID' AND json_extract(payload,'$.status')='DELIVERED' AND COALESCE(json_extract(payload,'$.service.state'),'') NOT IN ('Approved','Completed') AND json_extract(payload,'$.loyalty')=1)
SELECT id,coalesce((SELECT sum(earned) FROM paid WHERE customer=users.id),0)+10*(SELECT count(*) FROM shop_referrals r WHERE r.referrer=users.id AND r.customer IN (SELECT customer FROM paid))-coalesce((SELECT sum(points) FROM shop_redemptions r JOIN orders o ON o.id=r.order_id WHERE r.customer=users.id AND json_extract(o.payload,'$.status') NOT IN ('CANCELLED','REJECTED')),0) points FROM users;
CREATE TRIGGER IF NOT EXISTS check_redemption BEFORE INSERT ON shop_redemptions WHEN NEW.points<=0 OR NEW.points>COALESCE((SELECT points FROM shop_balance WHERE id=NEW.customer),0) BEGIN SELECT RAISE(ABORT,'Insufficient points'); END;
CREATE TABLE IF NOT EXISTS shop_clips(id TEXT NOT NULL,part INTEGER NOT NULL,data BLOB NOT NULL,PRIMARY KEY(id,part));
