import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchApi } from "./lib/api";
import { formatInr as money } from "@nool-and-nila/shared";
import { useAuth } from "./context/AuthContext";
import "./commerce.css";
export const post = async (path: string, body: any) =>
  (await fetchApi(path, { method: "POST", body: JSON.stringify(body) })).data;
export function useData(path: string, enabled = true) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["shop", user?.id, path],
    queryFn: async () => (await fetchApi(path)).data,
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: true,
  });
}
export function Pay({ id, admin = false }: { id: string; admin?: boolean }) {
  const { can } = useAuth(),
    qc = useQueryClient();
  const {
    data: o,
    error,
    refetch,
  } = useData("/shop/order?id=" + encodeURIComponent(id), !!id);
  const [reference, setRef] = useState(""),
    [reason, setReason] = useState(""),
    [kind, setKind] = useState("Return"),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  if (error) return <p role="alert">{error.message}</p>;
  if (!o) return <p>Retrieving order…</p>;
  const send = async (action: string, state?: string) => {
    setBusy(true);
    setMsg("");
    try {
      await post("/shop/order", {
        id,
        action,
        state,
        kind,
        reason,
        amount: o.totalPaise,
        reference: admin ? o.reference : reference,
        confirmed: admin,
      });
      await refetch();
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
      void qc.invalidateQueries({ queryKey: ["admin-orders"] });
      setMsg("Order updated.");
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  const paid = o.paymentStatus === "PAID",
    cancelled = ["CANCELLED", "REJECTED"].includes(o.status);
  const qr = o.gpay
    ? "upi://pay?" +
      new URLSearchParams({
        pa: o.gpay.upi,
        pn: o.gpay.payee,
        am: (o.totalPaise / 100).toFixed(2),
        cu: "INR",
        tn: o.orderNumber,
        tr: o.orderNumber,
      })
        .toString()
        .replace(/\+/g, "%20")
    : "";
  return (
    <section className="nn text-left my-3">
      <div className="panel">
        <div className="flex flex-wrap justify-between gap-3">
          <strong>
            {o.orderNumber} · {money(o.totalPaise)}
          </strong>
          <span>{o.status.replaceAll("_", " ")}</span>
        </div>
        {o.giftWrap && <p>Gift wrap · {o.giftMessage}</p>}
        {o.discountPaise > 0 && (
          <p>Discount applied · {money(o.discountPaise)}</p>
        )}
        {paid ? (
          <p className="text-green-800">
            GPay payment verified · {o.reference}
            {cancelled ? " · Contact the boutique about your refund." : ""}
          </p>
        ) : cancelled ? (
          <p>Order closed. Do not pay.</p>
        ) : !qr ? (
          <p>
            GPay QR is unavailable for this request. No payment has been
            collected here. Please contact the boutique before paying.
          </p>
        ) : (
          <>
            <h3>Google Pay · {money(o.totalPaise)}</h3>
            <p>
              {o.gpay.payee} · {o.gpay.upi}
            </p>
            {o.reference && (
              <p>
                Reference {o.reference} · awaiting boutique verification. Do not
                pay again.
              </p>
            )}
            {!admin && !o.reference && (
              <>
                <QRCodeSVG
                  className="mx-auto"
                  value={qr}
                  size={212}
                  marginSize={4}
                />
                <p>
                  Scan with Google Pay. Check the payee and amount before
                  approving. Never share your PIN.
                </p>
              </>
            )}
            {!admin ? (
              <div className="flex flex-wrap gap-2">
                <input
                  aria-label="UPI reference"
                  inputMode="numeric"
                  maxLength={12}
                  placeholder="12-digit UPI reference"
                  value={reference}
                  onChange={(e) => setRef(e.target.value)}
                />
                <button
                  disabled={busy || !/^\d{12}$/.test(reference)}
                  onClick={() => send("reference")}
                >
                  {o.reference ? "Correct reference" : "Submit reference"}
                </button>
              </div>
            ) : (
              can("orders.update") &&
              o.reference && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "I checked the merchant account and received " +
                          money(o.totalPaise) +
                          " under " +
                          o.reference +
                          ". Mark paid?",
                      )
                    )
                      void send("verify");
                  }}
                >
                  Verify receipt in merchant account
                </button>
              )
            )}
          </>
        )}
        {o.trackingNumber && (
          <p>
            {o.trackingCarrier} · {o.trackingNumber}{" "}
            {o.trackingUrl ? (
              <a href={o.trackingUrl} target="_blank" rel="noreferrer">
                Live courier tracking
              </a>
            ) : (
              String(o.trackingCarrier).toLowerCase().includes("blue dart") && (
                <a
                  href={
                    "https://www.bluedart.com/tracking?trackFor=0&trackNo=" +
                    encodeURIComponent(o.trackingNumber)
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  Track shipment
                </a>
              )
            )}
          </p>
        )}
        {o.service ? (
          <p>
            {o.service.kind} · {o.service.reason} · {o.service.state}{" "}
            {admin &&
              can("orders.update") &&
              ["Approved", "Declined", "Completed"].map((state) => (
                <button
                  key={state}
                  disabled={busy}
                  onClick={() => send("service", state)}
                >
                  {state}
                </button>
              ))}
          </p>
        ) : (
          !admin &&
          o.status === "DELIVERED" && (
            <details>
              <summary>Request return or exchange</summary>
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option>Return</option>
                <option>Exchange</option>
              </select>
              <input
                placeholder="Reason"
                onChange={(e) => setReason(e.target.value)}
              />
              <button disabled={busy} onClick={() => send("return")}>
                Submit request
              </button>
            </details>
          )
        )}
        {msg && <p role="status">{msg}</p>}
        <button
          className="secondary"
          onClick={() => {
            const sheet = document.getElementById("invoice-" + o.id);
            if (sheet) {
              document.body
                .appendChild(sheet.cloneNode(true) as HTMLElement)
                .classList.add("print-copy");
              try {
                window.print();
              } finally {
                document.querySelector(".print-copy")?.remove();
              }
            }
          }}
        >
          {paid ? "Invoice" : "Order summary"} · Print / Save PDF
        </button>
        <div hidden id={"invoice-" + o.id}>
          <h1>Nool &amp; Nila · {paid ? "Invoice" : "Order summary"}</h1>
          <p>
            {o.orderNumber} · {o.createdAt.slice(0, 10)} · {o.status}
          </p>
          <p>
            {o.customerName} · {o.shippingStreet}, {o.shippingCity},{" "}
            {o.shippingState} {o.shippingPostalCode}
          </p>
          <hr />
          {o.items.map((i: any) => (
            <p key={i.id}>
              {i.productName} · {i.productSku} × {i.quantity} ·{" "}
              {money(i.totalPaise)}
            </p>
          ))}
          <hr />
          <p>
            Shipping {money(o.shippingFeePaise)} · Discount{" "}
            {money(o.discountPaise)}
          </p>
          <strong>
            Total {money(o.totalPaise)} ·{" "}
            {paid ? "Paid by GPay" : "Payment unverified"}
          </strong>
        </div>
      </div>
    </section>
  );
}
export function Merchant() {
  const { user } = useAuth(),
    qc = useQueryClient();
  const owner = !!user?.roles?.includes("SUPER_ADMIN");
  const { data, error } = useData("/shop/config", owner);
  const [msg, setMsg] = useState("");
  if (!owner) return null;
  if (!data) return <p>{error?.message || "Loading payment settings…"}</p>;
  return (
    <form
      className="nn panel"
      onSubmit={async (e) => {
        e.preventDefault();
        const b: any = Object.fromEntries(new FormData(e.currentTarget));
        try {
          await post("/shop/config", {
            ...b,
            confirmed: !!b.confirmed,
            approval: !!b.approval,
          });
          await qc.invalidateQueries({ queryKey: ["shop"] });
          setMsg("Storefront settings saved.");
        } catch (err: any) {
          setMsg(err.message);
        }
      }}
    >
      <h3>GPay QR · owner settings</h3>
      <p>
        Leave UPI ID blank to pause new QR payments. Saved payee changes apply
        to new orders only.
      </p>
      <label>
        Read merchant QR from an image on this device
        <input
          type="file"
          accept="image/*"
          onChange={async (e) => {
            const form = e.target.form,
              file = e.target.files?.[0];
            if (!form || !file) return;
            try {
              const bitmap = await createImageBitmap(file),
                canvas = document.createElement("canvas");
              const scale = Math.min(
                1,
                1400 / Math.max(bitmap.width, bitmap.height),
              );
              canvas.width = bitmap.width * scale;
              canvas.height = bitmap.height * scale;
              const ctx = canvas.getContext("2d")!;
              ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
              bitmap.close();
              const value = (await import("jsqr")).default(
                ctx.getImageData(0, 0, canvas.width, canvas.height).data,
                canvas.width,
                canvas.height,
              )?.data;
              if (!value?.startsWith("upi://pay?")) throw Error();
              const params = new URL(value).searchParams;
              for (const [k, v] of [
                ["upi", "pa"],
                ["payee", "pn"],
              ])
                (form.elements.namedItem(k) as HTMLInputElement).value =
                  params.get(v) || "";
              (
                form.elements.namedItem("confirmed") as HTMLInputElement
              ).checked = false;
              setMsg("Check the decoded details before saving.");
            } catch {
              setMsg("Could not read a UPI QR. Enter the details manually.");
            }
          }}
        />
      </label>
      <div className="grid sm:grid-cols-2 gap-3">
        {[
          ["upi", "Merchant UPI ID"],
          ["payee", "Registered payee name"],
          ["coupon", "Festival coupon code"],
          ["percent", "Discount %", "number"],
          ["until", "Last valid date (UTC)", "date"],
          ["banner", "Announcement or offer"],
          ["logo", "Logo URL (HTTPS)"],
          ["accent", "Highlight colour", "color"],
        ].map(([k, label, type]) => (
          <label key={k}>
            {label}
            <input
              name={k}
              type={type || "text"}
              defaultValue={data[k] || (k === "accent" ? "#702c3b" : "")}
            />
          </label>
        ))}
      </div>
      <label>
        <input type="checkbox" name="confirmed" /> I verified the GPay
        destination in the merchant account.
      </label>
      <label>
        <input type="checkbox" name="loyalty" defaultChecked={data.loyalty} />{" "}
        Enable loyalty · 1 point per ₹100 on paid deliveries, 10 for a
        referral’s first paid delivery. Each point redeems ₹1.
      </label>
      <label>
        <input type="checkbox" name="approval" defaultChecked={data.approval} />{" "}
        Require publication approval for editors without review permission
      </label>
      <button>Save storefront and payment settings</button>
      <p role="status">{msg}</p>
    </form>
  );
}
