-- Additive migration for the existing Worker database. Apply once.
ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'ACTIVE';
ALTER TABLE users ADD COLUMN email_verified_at TEXT;
ALTER TABLE users ADD COLUMN last_login_at TEXT;
ALTER TABLE sessions ADD COLUMN session_id TEXT;
ALTER TABLE sessions ADD COLUMN refresh_hash TEXT;
ALTER TABLE sessions ADD COLUMN refresh_expires INTEGER;
ALTER TABLE sessions ADD COLUMN created_at INTEGER;
ALTER TABLE sessions ADD COLUMN last_seen INTEGER;
ALTER TABLE sessions ADD COLUMN revoked_at INTEGER;
UPDATE sessions SET session_id=token_hash WHERE session_id IS NULL;
CREATE UNIQUE INDEX sessions_refresh_hash ON sessions(refresh_hash) WHERE refresh_hash IS NOT NULL;
CREATE INDEX sessions_user_id ON sessions(user_id);
CREATE TABLE roles (id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL, protected INTEGER NOT NULL DEFAULT 0);
CREATE TABLE permissions (id TEXT PRIMARY KEY, description TEXT NOT NULL);
CREATE TABLE role_permissions (role_id TEXT NOT NULL REFERENCES roles(id), permission_id TEXT NOT NULL REFERENCES permissions(id), PRIMARY KEY(role_id,permission_id));
CREATE TABLE user_roles (user_id TEXT NOT NULL REFERENCES users(id), role_id TEXT NOT NULL REFERENCES roles(id), PRIMARY KEY(user_id,role_id));
CREATE INDEX user_roles_role ON user_roles(role_id);
CREATE TABLE auth_tokens (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), purpose TEXT NOT NULL, expires INTEGER NOT NULL, used_at INTEGER);
CREATE INDEX auth_tokens_user ON auth_tokens(user_id,purpose);
CREATE TABLE refresh_reuse (hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE audit_logs (id TEXT PRIMARY KEY, actor_id TEXT, action TEXT NOT NULL, target_type TEXT NOT NULL, target_id TEXT, outcome TEXT NOT NULL, metadata TEXT NOT NULL, request_id TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE INDEX audit_created ON audit_logs(created_at);
CREATE INDEX audit_actor ON audit_logs(actor_id,created_at);
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), category TEXT NOT NULL, priority TEXT NOT NULL, message TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT);
CREATE INDEX notifications_user ON notifications(user_id,created_at);
CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY REFERENCES users(id), theme TEXT NOT NULL DEFAULT 'light', notifications_enabled INTEGER NOT NULL DEFAULT 1, widgets TEXT NOT NULL DEFAULT '[]');
CREATE TABLE order_assignments (order_id TEXT PRIMARY KEY REFERENCES orders(id), user_id TEXT NOT NULL REFERENCES users(id), assigned_at TEXT NOT NULL);
CREATE INDEX assignments_user ON order_assignments(user_id);
CREATE TRIGGER protect_last_super_status BEFORE UPDATE OF status ON users
WHEN OLD.status='ACTIVE' AND NEW.status!='ACTIVE' AND EXISTS(SELECT 1 FROM user_roles WHERE user_id=OLD.id AND role_id='SUPER_ADMIN')
 AND (SELECT COUNT(*) FROM user_roles r JOIN users u ON u.id=r.user_id WHERE r.role_id='SUPER_ADMIN' AND u.status='ACTIVE')<=1
BEGIN SELECT RAISE(ABORT,'Final active Super Admin cannot be suspended'); END;
CREATE TRIGGER protect_last_super_role BEFORE DELETE ON user_roles
WHEN OLD.role_id='SUPER_ADMIN' AND EXISTS(SELECT 1 FROM users WHERE id=OLD.user_id AND status='ACTIVE')
 AND (SELECT COUNT(*) FROM user_roles r JOIN users u ON u.id=r.user_id WHERE r.role_id='SUPER_ADMIN' AND u.status='ACTIVE')<=1
BEGIN SELECT RAISE(ABORT,'Final active Super Admin cannot be removed'); END;

