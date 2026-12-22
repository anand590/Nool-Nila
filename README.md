# Nool & Nila access and operations upgrade

## Scope and readiness
This source package upgrades the existing React/Vite storefront and Cloudflare Worker/D1 application. It preserves the catalog, cart, wishlist, manual order workflow and visual identity. Production release requires the Cloudflare bindings and migrations described below. The older Express/Prisma checkout is outside the live Worker path and is not included.

## Architecture
The Worker serves the Vite assets and same-origin API. D1 stores users, hashed opaque sessions, permissions, role memberships, tokens, audit events, notifications, orders and inventory. `access-policy.js` defines the system policy and `security.js` owns authentication and permission checks. `backend.js` handles store operations and resource ownership. `operations.js` loads settings and collection overrides. React uses server-returned permissions for navigation. All protected operations also enforce permissions on the server.

## Local setup
Use Node 24 or newer and npm. The automated SQLite test adapter uses Node's built-in SQLite module.

~~~sh
npm install
npm run test
npm run lint
npm run build
npm run typecheck
npm run build:worker
~~~

The Worker build uses Wrangler's dry run. Set up the local D1 database with the SQL files in the order below. The configuration points to the Nool & Nila Cloudflare database. All commands below use --local and affect only local state. Use a separate Wrangler configuration for any real environment.

~~~sh
npx wrangler d1 execute nool-nila-store --local --file=schema.sql
npx wrangler d1 execute nool-nila-store --local --file=admin-migration.sql
npx wrangler d1 execute nool-nila-store --local --file=catalog-migration.sql
npx wrangler d1 execute nool-nila-store --local --file=inventory.sql
npx wrangler d1 migrations apply nool-nila-store --local
npm run dev
~~~

The initial SQL files are for a **new local database only**. Never run them against an existing production database. Email delivery needs a configured provider and a reachable PUBLIC_ORIGIN. Without it, registration awaits independent Super Admin verification. Password recovery by email remains unavailable until configured.

## Existing database migration
1. Review the actual schema and take a verified D1 backup/export. Test restoration in a separate environment. Check that existing `users`, `sessions`, `inventory`, `orders`, `media` and `product_overrides` match the Worker baseline.
2. Prepare an environment-specific Wrangler configuration and test against a copy. Set its migrations directory to `migrations` if needed. Apply 0001 through 0004 once in order using Wrangler migrations. These are additive. Legacy ADMIN accounts become ADMIN, all other legacy accounts become USER. Existing sessions remain valid until expiry and can exchange for cookies.
3. Configure email delivery and verify the public origin before enabling registration. Bootstrap a Super Admin as described below. Review existing admin accounts and rotate any previously shared credentials.
4. Run the test checklist and obtain explicit approval before any deployment or remote migration. No remote commands were run for this package.

Rollback is application-version rollback only after verifying schema compatibility. The additive tables and columns remain. For data recovery use the tested backup in a separate environment and plan a reviewed recovery. Automatic destructive down migrations are intentionally absent.

## Secure Super Admin bootstrap
Register and verify an ordinary account first. Independently confirm its identity and active verified status. Generate SQL locally and review it before an authorized database operator runs it.

~~~sh
node scripts/bootstrap-super-admin.js verified-owner@example.com
~~~

The generated statement only grants SUPER_ADMIN to an existing active verified account. It contains no password or secret. Legacy accounts lack a verification timestamp. Verify ownership through the organization's approved process before updating that timestamp through a separately reviewed administrative procedure. The final active Super Admin cannot be removed or suspended by the application.

## Environment
Set `RESEND_API_KEY` as a Worker secret, `MAIL_FROM` to a verified sender and `PUBLIC_ORIGIN` to the exact HTTPS site origin. Email is delivered through Resend when configured. No keys or passwords belong in source control. D1 binding is `DB` and static asset binding is `ASSETS`. Keep local secret files outside version control. Review provider costs and data handling before enabling email.

## Authentication
Passwords are SHA-256 prehashed and bcrypt hashed with cost 10. Legacy bcrypt and PBKDF2 hashes are upgraded after successful login. Registration creates a pending ordinary account. Verification and reset links contain random single-use tokens stored as hashes. Reset revokes all sessions. Access cookies are HttpOnly, SameSite=Lax, secure on HTTPS and expire after 15 minutes. Refresh cookies are HttpOnly, SameSite=Strict, scoped to the auth route and rotated on use. Remember me lasts up to 30 days; other sessions last up to 12 hours and use a browser-session cookie. Reuse revokes the user's sessions. Login attempts are rate limited per hashed connecting IP and window. Session revocation and permission changes are checked on subsequent requests.

## Permissions
The complete machine-readable matrix is in `access-policy.js`. Super Admin receives every permission. Admin manages boutique catalog, inventory, orders, categories, assignments and permitted accounts, and views analytics and exports. Staff sees catalog and assigned orders and can confirm or reject assigned requests. User has self-service access to their own account, cart, wishlist, requests and notifications. Guests use public catalog and guest cart flows. Custom roles may be created by holders of both roles.manage and permissions.manage. Grants must be within the actor's permission scope. Admin and Super Admin accounts are protected from ordinary administrators.

## API
All routes are under `/api/v1`. Responses generally contain `success` and `data`, or a safe error message. Mutations require a matching Origin in browser requests. Authentication routes include POST auth/register, login, refresh, logout, forgot-password, verify-email, reset-password, resend-verification, sessions/revoke and sessions/revoke-all; GET auth/me and auth/sessions. PATCH account/profile and GET/PATCH account/preferences manage the caller's data. GET notifications and POST notifications/read are scoped to the caller.

Administrative routes include GET/POST admin/users, GET/PATCH/DELETE admin/users/:id, PUT admin/users/:id/roles, POST admin/users/:id/sessions/revoke, GET admin/users/export, GET/POST admin/roles, PATCH admin/roles/:id, GET admin/permissions, GET admin/audit, GET admin/analytics and admin/reports/export, GET/POST admin/tasks, POST admin/notifications and GET/POST account/reports for assigned operational reports. Existing catalog, upload, orders, categories, inventory and settings routes retain their respective permission checks. Order review is restricted to assigned records for staff. Exports are audited.

## Database
0001 adds account status, session lifecycle fields, roles, permissions, memberships, token hashes, refresh reuse detection, audit logs, notifications, preferences and order assignments. 0002 seeds the system policy and maps existing accounts. 0003 adds settings, collection overrides and inventory movements. 0004 adds operational reports. Foreign keys and indexes support ownership and audit lookups. Triggers protect the final active Super Admin. Existing order and product data is retained.

## Dashboard and operations
Workspace navigation is permission aware and responsive. The overview uses live order and stock counts, the analytics view uses database aggregates and date filters, and the account page provides profile, sessions and notifications. The access screens support user search, filtering, pagination, account updates, role assignments and permission editing. Notifications refresh periodically. Audit logs capture administrative and security actions without passwords or tokens.

## Verification and limitations
Eleven automated tests pass. The test suite exercises the Worker directly against an isolated SQLite adapter, including role boundaries, session rotation, CSRF, ownership, reset, notifications, audit and store operations. This is a D1 API approximation. Local Wrangler D1 migrations and HTTP smoke checks passed. Browser automation and staging D1 verification remain outstanding. Email delivery tests use a stub. No real email or production migration was verified. Two-factor authentication is not implemented. Notification delivery uses polling. Audit and token retention cleanup requires an operator-approved retention policy. Rate limiting is per IP and needs Cloudflare edge controls for distributed attacks. The storefront still loads the catalog and inventory on most store API calls. Large datasets require further query restructuring and load testing. The old admin dashboard remains available as source but the workspace route uses the new overview. Accessibility has not been independently audited against WCAG 2.2 AA.

## Performance
The baseline production entry JavaScript was 507,461 bytes. The final upgraded build has a 499,070-byte entry and separate lazy-loaded workspace and admin chunks. The workspace chunk is approximately 16,100 bytes. Total downloaded bytes depend on the routes visited. These are uncompressed build sizes, and the upgraded total is larger. No production latency improvement has been measured. Dashboard counts now use SQL aggregates and bounded recent-order queries. Authentication endpoints bypass the full catalog scan.

## File inventory
New modules include access-policy.js, security.js, operations.js, migrations/0001_access.sql through 0004_reports.sql, scripts/seed-policy.js, scripts/bootstrap-super-admin.js, scripts/check-source.js, tests/, WorkspacePages.tsx, AccountSettings.tsx and TokenPage.tsx. Updated files include worker.js, backend.js, package.json, wrangler.jsonc, shared user types, the API client, auth context, routing, admin layout, product/order screens, and login, registration, recovery and account screens. The implementation plan is in docs/implementation-plan.md.


## Verification results
- Eleven Node test cases passed, including role boundaries, ownership, CSRF, token rotation, invitations, recovery, migration preservation and store operations.
- TypeScript, JavaScript syntax lint, Vite production build and Wrangler dry run passed.
- Local D1 migrations 0001–0004 applied successfully. Local HTTP smoke checks returned 200 for storefront, health and catalog, and 401 for protected routes and invalid login.
- npm audit reported zero known vulnerabilities across installed production and development dependencies at verification time.
- Browser accessibility, mobile rendering and live email delivery require independent verification. The lint command checks JavaScript syntax; TypeScript checks the frontend.
- No production latency benchmark was run. The baseline entry was 507,461 bytes. The final entry was approximately 499 KB, with additional lazy chunks. Total build output grew.

## Release gate
This is a candidate for staging review. Before production, validate the real schema and legacy session compatibility, rehearse migration and recovery, test the email provider and all role workflows in a browser, measure bcrypt CPU usage under the chosen Workers plan, and review data retention and abuse controls. Production deployment and remote migrations require separate approval.

## Reference
See docs/role-permission-matrix.md for the complete system policy, docs/file-inventory.md for changed files, and docs/implementation-plan.md for the phased plan. The system uses periodic notification polling. User-selectable widgets currently control overview cards, and analytics supports date filtering and CSV export. Browser accessibility certification, two-factor authentication and distributed rate limiting remain future work. Analytics includes registration-role, order-category and order-status filters.

See docs/implementation-report.md and docs/architecture-and-api.md for the detailed handoff.


## Production email configuration
Set RESEND_API_KEY as a Cloudflare secret and MAIL_FROM as a verified sender variable. PUBLIC_ORIGIN must match the deployed HTTPS origin. Until configured, new registrations require independent Super Admin attestation and email password recovery is unavailable. Super Admins can change their password under Account settings.


## Worker login provisioning
Under Workspace → Users, select Create worker login. Enter the worker's name and email, choose an authorized role, and create a temporary password. Open email draft to send it using your mail application. The password is shown once and must be changed on first sign-in. Existing eligible worker accounts support Issue new login credentials, which revokes their sessions.

Public registrations remain pending until an authorized administrator approves them. Email verification alone does not grant access. Temporary passwords sent by email may be visible to the mail provider. Use a trusted delivery channel when possible.
