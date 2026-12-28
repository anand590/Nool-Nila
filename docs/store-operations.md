# Store operations

## Before collecting payments

Open Admin → Store settings → GPay QR with the Super Admin account. Upload the merchant QR image for local decoding or enter the merchant UPI ID and name. Check both against Google Pay. The form saves the payee details, not the image. Check the destination on a second phone with a controlled order before advertising checkout. The app generates a standard UPI QR, so other UPI apps may recognize it. There are no card, cash or bank transfer checkout buttons.

New requests without a configured payee remain unpaid. A later settings change does not retroactively add a payee or replace an existing order’s destination. After configuration, customers see a QR immediately after placing their order. Guest customers should keep the order link in the same browser. Review the 12-digit reference, beneficiary, amount and actual credit in your merchant account before marking paid in Order requests. A submitted reference proves nothing on its own. Only a verified payment unlocks processing on QR orders. Print invoices through the browser. Handle refund transfers separately. Each GPay QR carries a unique payment ID in the note and transaction reference. The payer must provide their sending UPI ID and bank UTR after paying. The payment ID stays the same on reload and correction. Search by payment ID, payer UPI ID or UTR. A payer UPI ID is self-reported and can be used on more than one order. For simultaneous payments, open Order requests, choose GPay · Needs verification and search for the 12-digit UPI transaction ID from the incoming credit. Compare the order note if visible and enter the credited amount and ID from your own receipt. The payer name is customer supplied and the displayed submission time is when the ID was entered. If a customer used the wrong ID, request a correction after checking the merchant account. This releases the unverified ID and hides the QR to avoid a second payment. The printout is a basic receipt without tax calculations.

## Catalogue

Use Sarees → Excel import & barcode lookup. Download the CSV header template, keep its column order and save as CSV or XLSX. Use your category name and an existing image path or HTTPS URL. Review each draft before publishing. Imports stop on error and retain previous successful drafts. Recycle bin records are soft-deleted. Edit and publish to restore. Give each colour its own SKU and the same colour family code. The gallery accepts a cover and nine detail photos. Check plain-background removal visually. Descriptions use the device language model if available and otherwise use a template.

Photos and short MP4s (8 MB maximum) occupy D1 storage, including media uploaded before abandoning a form. Prefer external HTTPS video links for large files. The Business desk reports usage and provides a selectable capacity estimate. D1 Time Travel is the automatic recovery mechanism. Keep separate protected exports before releases. Never commit exports, merchant credentials or the Worker secret FACTOR_KEY. Preserve that key across deploys or enrolled users will need their recovery codes.

## Team and customers

The Business desk covers shifts, activity, verified sales, supplier costs and returns. Supplier purchases do not change stock. Use Inventory to receive goods. The forecast fits regularized linear trend and weekday effects using 56 completed UTC days and requires at least seven sales days. Sales totals exclude rejected and cancelled orders but do not reconcile refunds. Employee receipt totals attribute verification to the verifier.

The owner can opt into rewards in Store settings. Each ₹100 of paid delivered order value earns one point. A referred customer's first qualifying delivery earns the referrer ten points. Redemption is ₹1 per point. Coupons expire at the end of the selected UTC date. No campaign or loyalty discount is enabled by default.

Use Account settings for optional authenticator enrollment, personal referral links and notification history. Store the one-time recovery code privately. Photo matching uses colour, the drape preview is manual, and the Tamil switch covers key shopping labels. Cart reminders are in-app for signed-in customers. The app manifest supports installation on compatible browsers. Checkout requires a connection.

## Provider setup

Direct invitation email requires RESEND_API_KEY and MAIL_FROM for a verified sender. WhatsApp status notifications require WA_PHONE_ID, WA_TOKEN, WA_VERSION, WA_TEMPLATE and optionally WA_LANGUAGE. Use an approved two-parameter template for order number and status. Only customers who opted in at checkout qualify. Acceptance is recorded in the audit log and does not establish delivery. Use the courier's official tracking URL when shipping. No carrier API polls are scheduled.

Apply migrations/0006_shop.sql before deploying this version on an existing installation through 0005. Keep the existing DB binding. Build with npm run build, test with npm test, then deploy with Wrangler. The build excludes the static host redirect rule because Workers uses its own SPA routing.
