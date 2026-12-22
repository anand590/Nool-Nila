import { writeFileSync } from 'node:fs';
import { PERMISSIONS, SYSTEM_ROLES } from '../access-policy.js';
const quote = s => "'" + s.replaceAll("'","''") + "'";
const sql = [];
for (const [id,description] of Object.entries(PERMISSIONS))
  sql.push(`INSERT INTO permissions(id,description) VALUES(${quote(id)},${quote(description)});`);
for (const [id,r] of Object.entries(SYSTEM_ROLES)) {
  sql.push(`INSERT INTO roles(id,name,description,protected) VALUES(${quote(id)},${quote(r.name)},${quote(r.description)},1);`);
  for (const p of r.permissions) sql.push(`INSERT INTO role_permissions(role_id,permission_id) VALUES(${quote(id)},${quote(p)});`);
}
sql.push("INSERT INTO user_roles(user_id,role_id) SELECT id,CASE WHEN role='ADMIN' THEN 'ADMIN' ELSE 'USER' END FROM users;");
writeFileSync('migrations/0002_system_policy.sql',sql.join('\n')+'\n');
