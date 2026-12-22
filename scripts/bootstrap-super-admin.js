import {writeFileSync} from 'node:fs';
const email=process.argv[2];
if(!email || email.length>254 || !/^[^\s@']+@[^\s@']+\.[^\s@']+$/.test(email)) {
 console.error('Usage: node scripts/bootstrap-super-admin.js existing-verified-email');process.exit(1);
}
const q="'"+email.toLowerCase().replaceAll("'","''")+"'";
process.stdout.write("-- Review and run only after independently verifying ownership of this active account.\n"+
 "INSERT OR IGNORE INTO user_roles(user_id,role_id) SELECT id,'SUPER_ADMIN' FROM users WHERE email="+q+" AND status='ACTIVE' AND email_verified_at IS NOT NULL;\n"+
 "SELECT u.id,u.email FROM users u JOIN user_roles r ON r.user_id=u.id WHERE r.role_id='SUPER_ADMIN' AND u.email="+q+";\n");
