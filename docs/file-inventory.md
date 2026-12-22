# File inventory

Compared with the local Cloudflare application snapshot. Generated build outputs, dependencies and local database state are excluded.

## New files
- `.gitignore`
- `README.md`
- `access-policy.js`
- `apps/web/src/pages/account/AccountSettings.tsx`
- `apps/web/src/pages/admin/WorkspacePages.tsx`
- `apps/web/src/pages/auth/ResendVerification.tsx`
- `apps/web/src/pages/auth/TokenPage.tsx`
- `docs/architecture-and-api.md`
- `docs/file-inventory.md`
- `docs/implementation-plan.md`
- `docs/implementation-report.md`
- `docs/role-permission-matrix.md`
- `migrations/0001_access.sql`
- `migrations/0002_system_policy.sql`
- `migrations/0003_operations.sql`
- `migrations/0004_reports.sql`
- `operations.js`
- `scripts/bootstrap-super-admin.js`
- `scripts/check-source.js`
- `scripts/document-policy.js`
- `scripts/seed-policy.js`
- `security.js`
- `tests/d1.js`
- `tests/matrix.test.js`
- `tests/migration-invite.test.js`
- `tests/operations.test.js`
- `tests/security.test.js`

## Modified files
- `apps/web/package.json`
- `apps/web/src/app/App.tsx`
- `apps/web/src/context/AuthContext.tsx`
- `apps/web/src/lib/api.ts`
- `apps/web/src/pages/account/AccountPage.tsx`
- `apps/web/src/pages/admin/AdminLayout.tsx`
- `apps/web/src/pages/admin/AdminOrdersPage.tsx`
- `apps/web/src/pages/admin/AdminProductsPage.tsx`
- `apps/web/src/pages/auth/ForgotPasswordPage.tsx`
- `apps/web/src/pages/auth/LoginPage.tsx`
- `apps/web/src/pages/auth/RegisterPage.tsx`
- `backend.js`
- `package-lock.json`
- `package.json`
- `packages/shared/package.json`
- `packages/shared/src/constants/index.ts`
- `packages/shared/src/types/index.ts`
- `schema.sql`
- `worker.js`
- `wrangler.jsonc`

## Removed files
- `apps/web/public/_redirects` — redundant with Worker SPA fallback.
