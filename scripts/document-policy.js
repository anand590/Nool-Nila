import {SYSTEM_ROLES,PERMISSIONS} from '../access-policy.js';
import {writeFileSync} from 'node:fs';
const roles=Object.keys(SYSTEM_ROLES);
const rows=['# Role and permission matrix','','| Permission | '+roles.map(r=>SYSTEM_ROLES[r].name).join(' | ')+' |','|---|'+roles.map(()=> '---').join('|')+'|',
 ...Object.entries(PERMISSIONS).map(([p,d])=>'| '+p+' · '+d+' | '+roles.map(r=>SYSTEM_ROLES[r].permissions.includes(p)?'Yes':'—').join(' | ')+' |'),
 '','All signed-in users have ownership-scoped account, cart, wishlist, order history and notification access. Guests can browse public pages and use a guest cart. Custom roles combine the permissions above.',''];
writeFileSync('docs/role-permission-matrix.md',rows.join('\n'));
