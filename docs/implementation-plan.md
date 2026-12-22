# NOOL & NILA upgrade plan

## Phase 1 — Analysis and scope
The active application is the React/Vite storefront and Cloudflare Worker/D1 adaptation in
`work/nool-cloudflare`. The older GitHub checkout also contains an Express/Prisma API;
it is not the API serving the current Cloudflare site. The upgrade targets the active
Worker and reuses the storefront, catalog, checkout and admin screens. The original
checkout and deployed site will remain untouched. No publishing or remote migrations.

Existing capabilities include catalog search, product images, carts, wishlists,
registration, login, manual order requests and an admin catalog/order interface.
The Worker stores opaque bearer sessions in D1 and the browser stores tokens in
localStorage. Authorization currently checks a single role. Several admin actions
are incomplete, password recovery lacks delivery, and the Worker reads the entire
inventory/catalog on every API request. The older Express reset endpoint also reports
success without changing a password. Existing local admin seed credentials are unsafe
for production.

## Execution and validation
1. Add non-destructive D1 migrations for roles, permissions, sessions, tokens,
   notifications, preferences and audit events. Preserve existing users and orders.
2. Strengthen the existing opaque-session authentication with secure cookies, rotation,
   revocation, verification and single-use recovery. Email delivery is configured by
   operators; never return recovery tokens to clients.
3. Enforce permissions and ownership in the Worker, including protected user and role
   changes and final Super Admin protection.
4. Add permission-aware navigation, shared dashboards, real aggregate analytics,
   user/role management, notifications and audit views.
5. Harden uploads, headers, validation, rate limits and queries. Add automated tests
   against an isolated D1-compatible SQLite database and run type checks and builds.
6. Document setup, migrations, bootstrap, permission matrix, API, measurements and
   remaining limitations. No deployment or Git publishing.

Validation gates include additive migration checks, role/permission and ownership
tests, session lifecycle tests, frontend compilation and regression checks.
