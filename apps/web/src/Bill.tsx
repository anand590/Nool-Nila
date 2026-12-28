import React from "react";
import "./bill.css";

const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
});
const amount = (value: number) => rupees.format(value / 100);
const date = (value: string) =>
  new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
const words = (status: string) =>
  status
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());

export function Bill({ order: o }: { order: any }) {
  const paid = o.paymentStatus === "PAID";
  const status = paid
    ? "Paid"
    : o.paymentStatus === "NEEDS_CORRECTION"
      ? "Check UPI reference · Do not pay again"
      : o.paymentStatus === "UNDER_REVIEW"
      ? "Verification pending"
      : o.gpay
        ? "Awaiting payment"
        : "Payment unverified";
  const closed = ["CANCELLED", "REJECTED"].includes(o.status);
  const label = paid ? "Invoice" : "Order summary";
  const print = () => {
    const node = document.getElementById("invoice-" + o.id);
    if (!node) return;
    const copy = node.cloneNode(true) as HTMLElement;
    copy.removeAttribute("id");
    copy.classList.add("print-copy");
    document.body.appendChild(copy);
    const title = document.title;
    const clear = () => {
      copy.remove();
      document.title = title;
      window.removeEventListener("afterprint", clear);
    };
    document.title = "Nool & Nila - " + o.orderNumber;
    window.addEventListener("afterprint", clear);
    try {
      window.print();
    } catch (e) {
      clear();
      throw e;
    }
  };
  return (
    <>
      <button className="secondary" onClick={print}>
        {label} · Print / Save PDF
      </button>
      <details className="bill-preview">
        <summary>Preview {label.toLowerCase()}</summary>
        <div style={{ overflowX: "auto" }}>
          <article id={"invoice-" + o.id} className="nn-bill">
            <header>
              <div>
                <b>Nool &amp; Nila</b>
                <small>Threads of tradition</small>
              </div>
              <div>
                <h2>{label}</h2>
                <strong>{o.orderNumber}</strong>
              </div>
            </header>
            <div className="bill-address">
              <section>
                <small>Customer</small>
                <strong>{o.customerName}</strong>
                <div>{o.customerPhone}</div>
                <div>{o.customerEmail}</div>
              </section>
              <section>
                <small>Deliver to</small>
                <div>{o.shippingStreet}</div>
                {o.shippingLandmark && <div>{o.shippingLandmark}</div>}
                <div>
                  {o.shippingCity}, {o.shippingState}
                </div>
                <div>{o.shippingPostalCode} · India</div>
              </section>
              <section>
                <small>Order date</small>
                <strong>{date(o.createdAt)}</strong>
                <div>{words(o.status)}</div>
              </section>
            </div>
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Item &amp; SKU</th>
                  <th>Qty</th>
                  <th>Unit price</th>
                  <th>Amount</th>
                </tr>
              </thead>
              <tbody>
                {o.items.map((i: any, n: number) => (
                  <tr key={i.id || n}>
                    <td>{n + 1}</td>
                    <td>
                      <strong>{i.productName}</strong>
                      <div>
                        {[i.productSku, i.color].filter(Boolean).join(" · ")}
                      </div>
                    </td>
                    <td>{i.quantity}</td>
                    <td>{amount(i.pricePaise ?? i.totalPaise / i.quantity)}</td>
                    <td>{amount(i.totalPaise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="bill-foot">
              <section>
                <small>Payment status</small>
                <strong>{status}</strong>
                {o.gpay && <div>Google Pay QR</div>}
                {o.paymentId && <div>Payment ID · {o.paymentId}</div>}
                {o.paidAt && <div>Verified {date(o.paidAt)}</div>}
                {o.reference && <div>UPI reference · {o.reference}</div>}
                {closed && <div>Order closed · do not pay</div>}
                {o.giftWrap && <div>Gift wrapping requested</div>}
              </section>
              <section>
                <div>
                  Subtotal<span>{amount(o.subtotalPaise)}</span>
                </div>
                <div>
                  Shipping<span>{amount(o.shippingFeePaise || 0)}</span>
                </div>
                <div>
                  Discount
                  <span>
                    {o.discountPaise ? "−" : ""}
                    {amount(o.discountPaise || 0)}
                  </span>
                </div>
                <div>
                  Order total<span>{amount(o.totalPaise)}</span>
                </div>
              </section>
            </div>
            <footer>
              Thank you for choosing Nool &amp; Nila.
              <br />
              Please quote {o.orderNumber} for any order enquiries.
            </footer>
          </article>
        </div>
      </details>
    </>
  );
}
