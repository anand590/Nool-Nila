import React, { useState } from "react";
import { Link } from "react-router-dom";
import { post, useData } from "../../Commerce";
import { useAuth } from "../../context/AuthContext";
import { formatInr as money } from "@nool-and-nila/shared";
function Rows({ headers, rows }: { headers: string[]; rows: any[][] }) {
  return rows.length ? (
    <div className="overflow-auto max-h-80">
      <table>
        <thead>
          <tr>
            {headers.map((h) => (
              <th key={h}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p>No records yet.</p>
  );
}
// Fit a regularized daily trend and day-of-week effects over 8 weeks.
function forecast(sales: any[]) {
  const days = new Map<string, number>(sales.map((s) => [s.day, s.amount]));
  const values = Array.from(
    { length: 56 },
    (_, i) =>
      days.get(
        new Date(Date.now() - (56 - i) * 86400000).toISOString().slice(0, 10),
      ) || 0,
  );
  if (values.filter((v) => v > 0).length < 7) return null;
  const mean = values.reduce((a, b) => a + b, 0) / 56;
  const slope =
    values.reduce((a, v, i) => a + (i - 27.5) * (v - mean), 0) / 19000;
  const weekday = Array.from(
    { length: 7 },
    (_, d) =>
      values.reduce(
        (a, v, i) => (i % 7 === d ? a + v - mean - slope * (i - 27.5) : a),
        0,
      ) / 10,
  );
  return weekday.reduce(
    (sum, offset, i) => sum + Math.max(0, mean + slope * (28.5 + i) + offset),
    0,
  );
}
export default function Business() {
  const { user, can } = useAuth(),
    { data: shifts, refetch } = useData("/shop/shift");
  const {
    data: r,
    error,
    refetch: report,
  } = useData("/shop/report", can("analytics.view"));
  const { data: inv } = useData("/admin/inventory", can("inventory.manage"));
  const [msg, say] = useState(""),
    [cost, buy] = useState(0),
    [sale, sell] = useState(0),
    [extra, fees] = useState(0);
  const { data: events } = useData("/shop/activity");
  const open = shifts?.length && !shifts[0].ended;
  const total = (n: number) =>
    r.sales
      .filter(
        (s: any) =>
          s.day >=
          new Date(Date.now() - (n - 1) * 86400000).toISOString().slice(0, 10),
      )
      .reduce((sum: number, s: any) => sum + s.amount, 0);
  const prediction = r ? forecast(r.sales) : null;
  const clock = (value: string) =>
    value ? new Date(value).toLocaleString("en-IN") : "On shift";
  const [estimate, capacity] = useState(500);
  return (
    <section className="nn space-y-5">
      <h1 className="font-serif text-3xl">Business desk</h1>
      <div className="panel">
        <h3>{user?.name} · My shifts</h3>
        <button
          disabled={!shifts}
          onClick={async () => {
            try {
              await post("/shop/shift", { end: !!open });
              await refetch();
              if (r) void report();
            } catch (e: any) {
              say(e.message);
            }
          }}
        >
          {open ? "Clock out" : "Clock in"}
        </button>
        <details>
          <summary>My recent attendance</summary>
          <Rows
            headers={["Start", "End"]}
            rows={(shifts || []).map((s: any) => [
              clock(s.started),
              clock(s.ended),
            ])}
          />
        </details>
        <details>
          <summary>My recent work</summary>
          <Rows
            headers={["Activity", "When", "Record"]}
            rows={(events || []).map((e: any) => [
              e.action,
              clock(e.created_at),
              e.target_id,
            ])}
          />
        </details>
        {msg && <p role="status">{msg}</p>}
      </div>
      {error && <p role="alert">{error.message}</p>}
      {r && (
        <>
          <div className="panel">
            <h3>Verified sales</h3>
            <p>GPay receipts excluding cancelled and rejected orders · UTC</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {[1, 7, 30].map((n, i) => (
                <div key={n} className="bg-brand-ivory rounded-lg p-4">
                  <p>{["Today", "Last 7 days", "Last 30 days"][i]}</p>
                  <strong className="text-2xl">{money(total(n))}</strong>
                </div>
              ))}
            </div>
            <p>
              {prediction !== null
                ? "Estimated next 7 days · " +
                  money(Math.round(prediction)) +
                  " based on eight weeks of sales trends and weekday patterns."
                : "Forecast needs seven sales days in the previous eight weeks."}
            </p>
            <p>{r.carts} bags inactive for at least 24 hours</p>
            <Rows
              headers={["Date", "Orders", "Receipts"]}
              rows={r.sales.map((s: any) => [s.day, s.orders, money(s.amount)])}
            />
          </div>
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="panel">
              <h3>Storage</h3>
              <p>
                {r.media.files} uploaded photos ·{" "}
                {(r.media.bytes / 1e6).toFixed(2)} MB
              </p>
              <p>
                {r.clips.files} uploaded videos ·{" "}
                {(r.clips.bytes / 1e6).toFixed(2)} MB
              </p>
              {r.size != null && (
                <>
                  <p>Database · {(r.size / 1e6).toFixed(2)} MB used</p>
                  <progress
                    className="w-full"
                    value={r.size}
                    max={estimate * 1e6}
                  />
                  <p>
                    {Math.max(0, estimate - r.size / 1e6).toFixed(2)} MB
                    remaining at selected limit
                  </p>
                  <label>
                    Estimate using
                    <select
                      value={estimate}
                      onChange={(e) => capacity(+e.target.value)}
                    >
                      <option value={500}>500 MB · Free</option>
                      <option value={10000}>10 GB · Paid</option>
                    </select>
                  </label>
                </>
              )}
              <p>
                Cloudflare D1 Time Travel provides automatic recovery. Check
                retention and restore options in Cloudflare.
              </p>
            </div>
            <div className="panel">
              <h3>Profit per saree</h3>
              <label>
                Purchase price ₹
                <input
                  type="number"
                  min="0"
                  onChange={(e) => buy(+e.target.value)}
                />
              </label>
              <label>
                Selling price ₹
                <input
                  type="number"
                  min="0"
                  onChange={(e) => sell(+e.target.value)}
                />
              </label>
              <label>
                Other costs ₹
                <input
                  type="number"
                  min="0"
                  onChange={(e) => fees(+e.target.value)}
                />
              </label>
              <strong>
                Profit {money(Math.round((sale - cost - extra) * 100))} ·{" "}
                {sale ? (((sale - cost - extra) * 100) / sale).toFixed(1) : 0}%
                margin
              </strong>
            </div>
          </div>
          {can("inventory.manage") && (
            <section className="panel">
              <h3>Supplier purchases</h3>
              <p>
                Record costs here. Use Inventory to receive stock separately.
              </p>
              <form
                className="grid gap-2 sm:grid-cols-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const f = e.currentTarget,
                    b: any = Object.fromEntries(new FormData(f));
                  try {
                    await post("/shop/purchase", {
                      ...b,
                      cost: Math.round(+b.cost * 100),
                      units: +b.units,
                    });
                    f.reset();
                    await report();
                  } catch (err: any) {
                    alert(err.message);
                  }
                }}
              >
                <input required name="supplier" placeholder="Supplier" />
                <select required name="product">
                  <option value="">Choose SKU</option>
                  {inv?.products.map((p: any) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} · {p.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  name="units"
                  type="number"
                  min="1"
                  placeholder="Units"
                />
                <input
                  required
                  name="cost"
                  type="number"
                  min=".01"
                  step=".01"
                  placeholder="Unit cost ₹"
                />
                <button>Record purchase</button>
              </form>
              <Rows
                headers={["Supplier", "SKU", "Qty", "Cost"]}
                rows={r.purchases.map((p: any) => [
                  p.supplier,
                  inv?.products.find((i: any) => i.id === p.product)?.sku,
                  p.units,
                  money(p.units * p.cost),
                ])}
              />
            </section>
          )}
          {can("orders.read") && (
            <div className="panel">
              <h3>Returns & exchanges</h3>
              {!r.returns.length && <p>No requests.</p>}
              {r.returns.map((o: any) => (
                <Link key={o.id} to={"/admin/orders?orderId=" + o.id}>
                  {o.number} · {o.state}
                </Link>
              ))}
            </div>
          )}
          {can("audit.read") && (
            <div className="panel">
              <h3>Team activity</h3>
              <Rows
                headers={[
                  "Employee",
                  "Products created",
                  "Orders updated",
                  "Payments verified",
                ]}
                rows={r.team.map((t: any) => [
                  t.name,
                  t.uploads,
                  t.handled,
                  money(t.verified),
                ])}
              />
              <h3>Attendance</h3>
              <Rows
                headers={["Employee", "Start", "End"]}
                rows={r.attendance.map((s: any) => [
                  s.name,
                  clock(s.started),
                  clock(s.ended),
                ])}
              />
            </div>
          )}
        </>
      )}
    </section>
  );
}
