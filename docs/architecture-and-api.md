# Architecture and API reference

## Request flow
1. The same-origin Worker serves static assets and routes API requests.
2. The browser signs in with email and password. The Worker checks the stored hash and issues an opaque access and refresh cookie. Only hashes of session tokens are stored.
3. The Worker resolves the session and current role memberships on every protected request. A permission check is followed by ownership or assignment checks where applicable.
4. Refresh rotates both tokens. Reuse revokes the user's sessions. Logging out or changing a password revokes sessions.
5. The frontend uses returned permissions for navigation and clears its query cache on login and logout. Server authorization remains authoritative.

## Storage
Users and sessions retain their original primary keys. Roles and permissions are linked through user_roles and role_permissions. auth_tokens stores hashed verification, invitation and reset tokens. Notifications and preferences are scoped by user ID. Audit logs hold actor, action, target, outcome, metadata, request ID and time. Order assignments and operational reports reference existing orders. Inventory movements record previous and new stock. Store settings and category overrides are additive.

## Endpoint groups
All paths below are relative to /api/v1. Successful JSON responses have success and data fields. Errors include a safe message and an HTTP status.

| Routes | Access |
|---|---|
| GET products, products/:slug, categories, settings, health | Public |
| POST auth/register, login, forgot-password, resend-verification, verify-email, reset-password | Public, origin checked and rate limited |
| POST auth/refresh, logout, exchange | Cookie or legacy session lifecycle |
| GET auth/me, auth/sessions; POST auth/sessions/revoke, revoke-all | Signed in, own sessions |
| PATCH account/profile; GET/PATCH account/preferences | Signed in, own account |
| GET account/dashboard, notifications; POST notifications/read | Signed in, own data |
| GET/POST account/reports | records.approve; submissions require assignment or tasks.manage |
| GET/POST admin/users; GET/PATCH/DELETE admin/users/:id | users.read/create/update/delete respectively; protected accounts checked |
| PUT admin/users/:id/roles | roles.manage, grant scope checked |
| POST admin/users/:id/sessions/revoke | users.update, protected accounts checked |
| GET admin/users/export | users.read and reports.export |
| GET/POST admin/roles; PATCH admin/roles/:id; GET admin/permissions | Role and permission management for writes; restricted reads |
| GET admin/dashboard | dashboard.view, results limited by operational permissions |
| GET admin/analytics, admin/reports/export | analytics.view; export also requires reports.export |
| GET admin/audit | audit.read |
| GET/POST admin/tasks | tasks.manage |
| POST admin/notifications | notifications.manage |
| GET/POST/PATCH/DELETE admin/products; POST admin/upload | catalog.read or catalog.write |
| GET admin/orders; PATCH admin/orders/:id/status | orders.read/update or assigned records.approve |
| GET admin/inventory; POST admin/inventory/adjustments | inventory.manage |
| GET/POST admin/categories | catalog.read or categories.manage |
| GET/PATCH admin/settings | settings.manage |
| cart, wishlist, orders | Ownership-scoped; guest cart and wishlist use a random browser session ID |

Analytics accepts from/to dates, a registration role, an order category and an order status. CSV exports honor the same filters. Role distribution represents current memberships.

## Security notes
Use HTTPS and a verified email sender. Protect Cloudflare account access and secrets. Cookies are HttpOnly and Secure on HTTPS. Mutations require a matching browser Origin, with a compatibility path for existing bearer sessions. SQL values are bound. Image uploads are size limited and checked for JPEG, PNG or WebP signatures. Content Security Policy restricts scripts to the site origin. Existing externally hosted HTTPS product images remain permitted. Browser sessions are not encrypted at rest by the application; D1 access must remain restricted.

The local test adapter approximates D1 transactions. Cloudflare Workers CPU limits, email deliverability, real data migration and browser behavior need staging verification. Audit retention, backups and distributed abuse controls require operational configuration.
