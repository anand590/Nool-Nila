CREATE TRIGGER restock_cancelled AFTER UPDATE OF payload ON orders
WHEN json_extract(NEW.payload,'$.status') IN ('CANCELLED','REJECTED')
 AND json_extract(OLD.payload,'$.status') NOT IN ('CANCELLED','REJECTED')
BEGIN
 UPDATE inventory SET stock=stock+(SELECT quantity FROM order_items WHERE order_id=NEW.id AND product_id=inventory.product_id)
 WHERE product_id IN (SELECT product_id FROM order_items WHERE order_id=NEW.id);
END;
