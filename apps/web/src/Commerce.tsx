import React, { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fetchApi } from "./lib/api";
import { formatInr as money } from "@nool-and-nila/shared";
import { useAuth } from "./context/AuthContext";
import "./commerce.css";
import { Bill } from "./Bill";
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
  const [upi, setUpi] = useState<string | null>(null);
  const [payer, setPayer] = useState<string | null>(null);
  const [received, setReceived] = useState("");
  React.useEffect(() => {
    setRef(""); setPayer(null); setUpi(null); setReceived(""); setMsg("");
  }, [id]);
  const paymentBlock = React.useRef<HTMLDivElement>(null);
  const focused = React.useRef("");
  React.useLayoutEffect(() => {
    if (
      !admin &&
      paymentBlock.current &&
      focused.current !== id &&
      location.pathname.startsWith("/orders/confirmation/")
    ) {
      focused.current = id;
      paymentBlock.current.scrollIntoView({
        block: "center",
        behavior: "instant",
      });
    }
  }, [o, id, admin]);
  if (error) return <p role="alert">{error.message}</p>;
  if (!o) return <p>Retrieving order…</p>;
  const payerUpi = (upi ?? o.payerUpi ?? "").trim().toLowerCase();
  const validUpi = payerUpi.length <= 100 && /^[a-z0-9][a-z0-9._-]*@[a-z0-9][a-z0-9.-]*$/.test(payerUpi)
    && payerUpi !== o.gpay?.upi?.trim().toLowerCase();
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
        amount: action === "verify" ? Math.round(Number(received) * 100) : o.totalPaise,
        reference: admin && action !== "verify" ? o.reference : reference,
        payerName: payer ?? o.payerName ?? "",
        payerUpi: action === "reference" ? payerUpi : undefined,
        confirmed: admin,
      });
      setRef(""); setPayer(null); setUpi(null); setReceived("");
      await refetch();
      void qc.invalidateQueries({ queryKey: ["my-orders"] });
      void qc.invalidateQueries({ queryKey: ["admin-orders"] });
      setMsg(action === "reference" ? "Reference submitted. Please wait for verification." : "Order updated.");
    } catch (e: any) {
      if (e.status === 409) void refetch();
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };
  const needsCorrection = o.paymentStatus === "NEEDS_CORRECTION";
  const matches = reference === o.reference && /^\d+(\.\d{1,2})?$/.test(received) &&
    Math.round(Number(received) * 100) === o.totalPaise;
  const paid = o.paymentStatus === "PAID",
    cancelled = ["CANCELLED", "REJECTED"].includes(o.status);
  const qr = o.gpay
    ? "upi://pay?" +
      new URLSearchParams({
        pa: o.gpay.upi,
        pn: o.gpay.payee,
        am: (o.totalPaise / 100).toFixed(2),
        cu: "INR",
        tn: o.paymentId ?? o.orderNumber,
        tr: o.paymentId ?? o.orderNumber,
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
        {o.paymentId && (
          <div className="rounded-lg bg-stone-50 px-3 py-2">
            Payment ID · <strong className="font-mono select-all text-brand-maroon">{o.paymentId}</strong>
            {o.payerUpi && <p>Payer UPI ID (customer supplied) · <span className="select-all">{o.payerUpi}</span></p>}
          </div>
        )}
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
            {needsCorrection && <p role="alert" className="text-amber-900">
              {admin ? "Waiting for a corrected UPI transaction ID." : "Please check your existing receipt and correct the UPI transaction ID. Do not pay again."}
            </p>}
            {o.reference && (
              <p>
                UPI transaction ID · <strong className="font-mono">{o.reference}</strong>
                {o.payerName && <> · Payer reported as {o.payerName}</>}
                {o.referenceSubmittedAt && <> · Submitted {new Date(o.referenceSubmittedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} IST</>}
                <br />Awaiting boutique verification. Do not pay again.
              </p>
            )}
            {!admin && !o.reference && !needsCorrection && (
              <>
                <div ref={paymentBlock}>
                  <QRCodeSVG
                    className="mx-auto"
                    value={qr}
                    size={212}
                    marginSize={4}
                  />
                </div>
                <p>
                  Scan with Google Pay. The payment ID is included in the QR note. Check the payee and amount before
                  approving. Never share your PIN.
                </p>
              </>
            )}
            {!admin ? (
              <div className="grid gap-3">
                <p>After paying, open the successful payment in Google Pay and copy the 12-digit UPI transaction ID (UTR). Use the ID from the receipt, not the order number.</p>
                <label>Payer’s UPI ID (required)
                  <input required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={100}
                    placeholder="name@bank" value={upi ?? o.payerUpi ?? ""}
                    onChange={e=>setUpi(e.target.value)} aria-invalid={!!payerUpi && !validUpi} />
                </label>
                <p className="text-xs text-stone-600">Enter the UPI ID of the account that sent the money. If someone else paid, use their UPI ID. Never enter a PIN or OTP.</p>
                {payerUpi && !validUpi && <p role="alert" className="text-red-800">Use the sender’s UPI ID in the form name@bank. The shop’s UPI ID cannot be used.</p>}
                <label>Payer name on the receipt (optional)
                  <input autoComplete="off" maxLength={80} value={payer ?? o.payerName ?? ""}
                    placeholder="Useful if someone else paid" onChange={e=>setPayer(e.target.value)} />
                </label>
                <label>UPI transaction ID
                  <input inputMode="numeric" autoComplete="off" placeholder="12 digits"
                    value={reference} onChange={e=>setRef(e.target.value.replace(/[\s-]/g,""))} />
                </label>
                <button disabled={busy || !validUpi || !/^\d{12}$/.test(reference)} onClick={()=>send("reference")}>
                  {o.reference || needsCorrection ? "Correct reference" : "Submit reference"}
                </button>
              </div>
            ) : can("orders.update") && o.reference && (
              <div className="grid gap-3 rounded-lg bg-stone-50 p-4">
                <strong>Match the incoming credit for {o.customerName}</strong>
                <p>Use your own bank or GPay receipt. Compare the payment ID in the note and the sender’s UPI ID when available. A matching amount or payer name alone is insufficient.</p>
                <label>UPI transaction ID from your receipt
                  <input inputMode="numeric" autoComplete="off" value={reference}
                    onChange={e=>setRef(e.target.value.replace(/[\s-]/g,""))} placeholder="12 digits" />
                </label>
                <label>Amount received (₹)
                  <input inputMode="decimal" autoComplete="off" value={received} placeholder="0.00"
                    onChange={e=>setReceived(e.target.value.trim())} />
                </label>
                {reference && received && <p role="status" className={matches?"text-green-800":"text-red-800"}>
                  {matches ? "ID and amount match this order." : "ID or amount does not match. Check the receipt."}
                </p>}
                <button disabled={busy || !matches} onClick={()=>{
                  if(confirm("Confirm the credit of "+money(o.totalPaise)+" for "+o.customerName+" · "+o.orderNumber+" · UTR "+reference+"?")) void send("verify");
                }}>Confirm payment received</button>
                <button className="secondary" disabled={busy} onClick={()=>{
                  if(confirm("Release this unverified ID and ask for a correction on the order page?")) void send("correction");
                }}>Request corrected ID</button>
              </div>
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
        <Bill order={o} />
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
