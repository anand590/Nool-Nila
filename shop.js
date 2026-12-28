import { requirePermission, recordAudit, notify } from "./security.js";
import { hasPermission } from "./access-policy.js";
const fail = (message, status = 400) => {
  throw Object.assign(new Error(message), { status });
};
const clean = (v, n = 120) =>
  typeof v === "string" ? v.trim().slice(0, n) : "";
const now = () => new Date().toISOString();
// A reversible encoding of the unique, fixed-width public order number.
// This also gives older orders stable payment IDs without rewriting their rows.
export function paymentIdFor(number) {
  const parts = /^NN-(\d{4})-([A-F0-9]{12})$/.exec(number);
  return parts
    ? "PAY" + BigInt("0x" + parts[1] + parts[2]).toString(36).toUpperCase()
    : "PAY-" + number;
}
export function readOrder(payload) {
  const order = JSON.parse(payload);
  order.paymentId ??= paymentIdFor(order.orderNumber);
  return order;
}

export async function config(db) {
  const row = await db
    .prepare("SELECT payload FROM app_settings WHERE id='commerce'")
    .first();
  return row ? JSON.parse(row.payload) : {};
}
export function discount(c, code, total) {
  const key = clean(code, 40).toUpperCase();
  if (!key) return 0;
  if (
    !c.coupon ||
    key !== c.coupon ||
    (c.until && now().slice(0, 10) > c.until)
  )
    fail("Invalid or expired coupon.");
  return Math.floor((total * c.percent) / 100);
}
export async function shop({
  db,
  path,
  user,
  body: b,
  owner,
  method,
  request,
  products,
  allProducts,
  env,
}) {
  const s = (q, ...args) => db.prepare(q).bind(...args);
  const one = (...a) => s(...a).first(),
    list = async (...a) => (await s(...a).all()).results;
  const permit = (p) => requirePermission(user, p);
  const get = method === "GET",
    post = method === "POST",
    q = new URL(request.url).searchParams;
  const c = await config(db);
  if (path === "shop/rewards" && get && user)
    return {
      enabled: !!c.loyalty,
      points:
        (await one("SELECT points FROM shop_balance WHERE id=?", user.id))
          ?.points || 0,
    };
  if (path === "shop/colours" && get)
    return {
      items: products.map(
        ({
          name,
          slug,
          colorHex,
          color,
          weave,
          fabric,
          pricePaise,
          images,
        }) => ({
          name,
          slug,
          colorHex,
          color,
          weave,
          fabric,
          pricePaise,
          images: images.slice(0, 1),
        }),
      ),
    };
  if (path === "shop/display" && get)
    return {
      banner: c.banner,
      logo: c.logo,
      accent: c.accent,
      ready: !!c.upi,
      whatsapp: !!(
        env.WA_PHONE_ID &&
        env.WA_TOKEN &&
        env.WA_VERSION &&
        env.WA_TEMPLATE
      ),
    };
  if (path === "shop/reminder" && get && user)
    return one(
      "SELECT sum(quantity) count FROM cart c JOIN shop_baskets b ON b.owner=c.owner WHERE b.owner=? AND b.changed<datetime('now','-1 day')",
      owner,
    );
  if (path === "shop/quote" && post) {
    if (!owner) fail("Session required", 401);
    const rows = await list(
      "SELECT product_id,quantity FROM cart WHERE owner=?",
      owner,
    );
    return discount(
      c,
      b.code,
      rows.reduce(
        (sum, r) =>
          sum +
          r.quantity *
            (products.find((p) => p.id === r.product_id)?.pricePaise || 0),
        0,
      ),
    );
  }
  if (path === "shop/config") {
    permit("settings.manage");
    if (!user.roles.includes("SUPER_ADMIN"))
      fail("Owner access required.", 403);
    if (get) return c;
    if (post) {
      const next = {
        loyalty: !!b.loyalty,
        upi: clean(b.upi, 100),
        payee: clean(b.payee, 80),
        coupon: clean(b.coupon, 40).toUpperCase(),
        percent: Number(b.percent || 0),
        until: clean(b.until, 10),
        banner: clean(b.banner, 180),
        logo: clean(b.logo, 400),
        accent: clean(b.accent, 7),
        approval: !!b.approval,
      };
      if (
        next.upi &&
        (!/^[\w.-]{2,}@[\w.-]{2,}$/.test(next.upi) ||
          !next.payee ||
          b.confirmed !== true)
      )
        fail("Confirm the GPay payee and UPI ID.");
      if (
        (next.logo && !/^https:\/\/|^\/media\/[\w-]+$/.test(next.logo)) ||
        (next.accent && !/^#[a-f0-9]{6}$/i.test(next.accent)) ||
        !Number.isInteger(next.percent) ||
        next.percent < 0 ||
        next.percent > 90 ||
        (next.coupon && !next.percent)
      )
        fail("Check logo, colour and discount (1–90%).");
      await s(
        "INSERT INTO app_settings VALUES('commerce',?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload",
        JSON.stringify(next),
      ).run();
      await recordAudit(db, user, "commerce.update", "settings", "commerce", {
        destinationChanged: c.upi !== next.upi,
      });
      return next;
    }
  }
  if (path === "shop/order") {
    const id = get ? q.get("id") : b.id;
    const row = await one("SELECT owner,payload FROM orders WHERE id=?", id);
    const manager = hasPermission(user, get ? "orders.read" : "orders.update");
    if (!row || (!manager && row.owner !== owner))
      fail("Order unavailable.", 404);
    const o = readOrder(row.payload);
    if (get) return o;
    if (!post) fail("Unsupported action");
    if (b.action === "return") {
      if (
        row.owner !== owner ||
        o.status !== "DELIVERED" ||
        o.service ||
        !["Return", "Exchange"].includes(b.kind) ||
        !clean(b.reason)
      )
        fail("Check request details.");
      o.service = {
        kind: b.kind,
        reason: clean(b.reason, 500),
        state: "Requested",
      };
    } else if (b.action === "service") {
      permit("orders.update");
      if (
        !o.service ||
        !["Approved", "Declined", "Completed"].includes(b.state)
      )
        fail("Invalid decision");
      o.service.state = b.state;
    } else {
      if (
        !o.gpay ||
        ["CANCELLED", "REJECTED"].includes(o.status) ||
        o.paymentStatus === "PAID"
      )
        fail("Payment unavailable.");
      if (b.action === "reference") {
        if (row.owner !== owner || !/^\d{12}$/.test(clean(b.reference)))
          fail("Enter the 12-digit UPI reference.");
        const payerUpi = typeof b.payerUpi === "string" ? b.payerUpi.trim().toLowerCase() : "";
        if (payerUpi.length > 100 || !/^[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*$/.test(payerUpi))
          fail("Enter the payer’s UPI ID, such as name@bank.");
        if (payerUpi === o.gpay.upi.trim().toLowerCase())
          fail("Enter the UPI ID used to send the payment, not the store’s UPI ID.");
        o.payerUpi = payerUpi;
        o.reference = clean(b.reference);
        o.payerName = clean(b.payerName, 80);
        o.referenceSubmittedAt = now();
        o.paymentStatus = "UNDER_REVIEW";
      } else if (b.action === "correction") {
        permit("orders.update");
        if (!o.reference || o.reference !== b.reference || o.paymentStatus !== "UNDER_REVIEW")
          fail("Reference changed. Refresh before requesting correction.", 409);
        delete o.reference;
        delete o.payerName;
        delete o.payerUpi;
        delete o.referenceSubmittedAt;
        o.paymentStatus = "NEEDS_CORRECTION";
      } else if (b.action === "verify") {
        permit("orders.update");
        if (
          o.paymentStatus !== "UNDER_REVIEW" ||
          !o.reference ||
          b.reference !== o.reference ||
          b.amount !== o.totalPaise ||
          b.confirmed !== true
        )
          fail("Check payment details again.");
        o.paymentStatus = "PAID";
        o.paidAt = now();
        o.verifiedBy = user.id;
      } else fail("Invalid action");
    }
    o.updatedAt = now();
    // Claim the reference in the same SQLite write as the order update.
    // Two concurrent submissions cannot both observe an unclaimed reference.
    const claim = b.action === "reference" || b.action === "verify";
    const update = s(
      "UPDATE orders SET payload=? WHERE id=? AND payload=?" +
        (claim ? ` AND NOT EXISTS (
          SELECT 1 FROM orders AS other WHERE other.id<>?
          AND json_extract(other.payload,'$.reference')=?
          AND json_extract(other.payload,'$.status') NOT IN ('REJECTED','CANCELLED')
        ) AND NOT EXISTS (SELECT 1 FROM shop_payments WHERE reference=?)` : ""),
      JSON.stringify(o), id, row.payload,
      ...(claim ? [id, o.reference, o.reference] : []),
    );
    let result;
    try {
      [result] = await db.batch([
        update,
        ...(b.action === "verify"
          ? [
              s(
                "INSERT INTO shop_payments SELECT ?,?,?,? WHERE changes()=1",
                o.reference,
                id,
                user.id,
                o.paidAt,
              ),
            ]
          : []),
      ]);
    } catch {
      fail("Payment reference already used or order changed.", 409);
    }
    if (!result.meta.changes) {
      if (claim) fail("Reference already used or order changed. Check the UPI transaction ID and refresh. Do not pay again.", 409);
      fail("Order changed. Refresh and retry.", 409);
    }
    await recordAudit(db, user, "order." + b.action, "order", id);
    if (o.userId && manager)
      await notify(
        db,
        o.userId,
        "request",
        o.orderNumber + " · " + (b.action === "correction" ? "Check your UPI transaction ID. Do not pay again." : o.service?.state || o.paymentStatus),
      );
    return o;
  }
  if (path === "shop/reviews") {
    const id = get ? q.get("id") : b.id;
    if (!products.some((p) => p.id === id)) fail("Unknown saree");
    if (get)
      return list(
        "SELECT stars,comment,created FROM shop_reviews WHERE product=? ORDER BY created DESC LIMIT 100",
        id,
      );
    if (!user || !post) fail("Sign in first.", 401);
    if (b.alert) {
      await s(
        "INSERT OR IGNORE INTO shop_alerts VALUES(?,?)",
        id,
        user.id,
      ).run();
      return true;
    }
    if (
      !Number.isInteger(b.stars) ||
      b.stars < 1 ||
      b.stars > 5 ||
      !clean(b.comment)
    )
      fail("Rate and describe your purchase.");
    if (
      !(await one(
        "SELECT 1 FROM orders o JOIN order_items i ON o.id=i.order_id WHERE o.owner=? AND i.product_id=? AND json_extract(o.payload,'$.status')='DELIVERED'",
        owner,
        id,
      ))
    )
      fail("Only customers with a delivered order can review this saree.");
    await s(
      "INSERT OR REPLACE INTO shop_reviews VALUES(?,?,?,?,?)",
      id,
      user.id,
      b.stars,
      clean(b.comment, 500),
      now(),
    ).run();
    return true;
  }
  if (path === "shop/activity" && get) {
    permit("dashboard.view");
    return list(
      "SELECT action,created_at,target_id FROM audit_logs WHERE actor_id=? AND (action LIKE 'order.%' OR action LIKE 'catalog.%' OR action='inventory.adjust') ORDER BY created_at DESC LIMIT 30",
      user.id,
    );
  }
  if (path === "shop/shift") {
    permit("dashboard.view");
    if (post) {
      if (b.end)
        await s(
          "UPDATE shop_shifts SET ended=? WHERE actor=? AND ended IS NULL",
          now(),
          user.id,
        ).run();
      else
        await s(
          "INSERT OR IGNORE INTO shop_shifts VALUES(?,?,?,NULL)",
          crypto.randomUUID(),
          user.id,
          now(),
        ).run();
    }
    return list(
      "SELECT started,ended FROM shop_shifts WHERE actor=? ORDER BY started DESC LIMIT 15",
      user.id,
    );
  }
  if (path === "shop/purchase" && post) {
    permit("inventory.manage");
    if (
      !allProducts.some((p) => p.id === b.product) ||
      !clean(b.supplier) ||
      !Number.isSafeInteger(b.cost) ||
      b.cost < 1 ||
      b.cost > 1e9 ||
      !Number.isInteger(b.units) ||
      b.units < 1 ||
      b.units > 100000
    )
      fail("Check purchase details.");
    const id = crypto.randomUUID();
    await s(
      "INSERT INTO shop_purchases VALUES(?,?,?,?,?,?,?)",
      id,
      b.product,
      clean(b.supplier),
      b.units,
      b.cost,
      now(),
      user.id,
    ).run();
    await recordAudit(db, user, "purchase.record", "purchase", id);
    return true;
  }
  if (path === "shop/report" && get) {
    permit("analytics.view");
    const media = await db
      .prepare(
        "SELECT count(*) files,coalesce(sum(length(data)),0) bytes FROM media",
      )
      .all();
    const sales = await list(
      "SELECT substr(json_extract(payload,'$.paidAt'),1,10) day,sum(json_extract(payload,'$.totalPaise')) amount,count(*) orders FROM orders WHERE json_extract(payload,'$.paymentStatus')='PAID' AND json_extract(payload,'$.status') NOT IN ('REJECTED','CANCELLED') GROUP BY day ORDER BY day DESC",
    );
    const team = hasPermission(user, "audit.read")
      ? await list(
          "SELECT u.name,count(DISTINCT CASE WHEN a.action='catalog.create' THEN a.target_id END) uploads,count(DISTINCT CASE WHEN a.action='order.status' THEN a.target_id END) handled,coalesce(sum(CASE WHEN a.action='order.verify' THEN json_extract(o.payload,'$.totalPaise') ELSE 0 END),0) verified FROM audit_logs a JOIN users u ON a.actor_id=u.id LEFT JOIN orders o ON a.target_id=o.id WHERE a.action IN ('catalog.create','order.status','order.verify') GROUP BY u.id",
        )
      : [];
    const attendance = hasPermission(user, "audit.read")
      ? await list(
          "SELECT u.name,s.started,s.ended FROM shop_shifts s JOIN users u ON s.actor=u.id ORDER BY started DESC LIMIT 100",
        )
      : [];
    const purchases = hasPermission(user, "inventory.manage")
      ? await list(
          "SELECT * FROM shop_purchases ORDER BY created DESC LIMIT 250",
        )
      : [];
    const returns = hasPermission(user, "orders.read")
      ? await list(
          "SELECT id,number,json_extract(payload,'$.service.state') state FROM orders WHERE json_extract(payload,'$.service') IS NOT NULL",
        )
      : [];
    const carts = await one(
      "SELECT count(DISTINCT c.owner) n FROM cart c JOIN shop_baskets b ON c.owner=b.owner WHERE b.changed<datetime('now','-1 day')",
    );
    const clips = await one(
      "SELECT count(DISTINCT id) files,coalesce(sum(length(data)),0) bytes FROM shop_clips",
    );
    return {
      clips,
      media: media.results[0],
      size: media.meta?.size_after,
      sales,
      team,
      attendance,
      purchases,
      returns,
      carts: carts.n,
    };
  }
  fail("Unknown action", 404);
}
