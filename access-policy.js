export const PERMISSIONS = {
  'users.read':'Inspect permitted user accounts', 'users.create':'Invite users',
  'users.update':'Update permitted accounts', 'users.delete':'Deactivate permitted accounts',
  'roles.manage':'Manage roles and assignments', 'permissions.manage':'Edit role permissions',
  'dashboard.view':'View a permission-aware dashboard', 'analytics.view':'View aggregate analytics',
  'reports.export':'Export authorized reports', 'settings.manage':'Manage store settings',
  'audit.read':'Read security and administrative audit events', 'records.approve':'Approve assigned requests',
  'catalog.read':'View inventory management', 'catalog.write':'Manage saree catalog',
  'inventory.manage':'Adjust inventory', 'orders.read':'Read order requests',
  'orders.update':'Update order status', 'categories.manage':'Manage categories',
  'tasks.manage':'Assign operational requests', 'notifications.manage':'Send administrative announcements'
};
export const SYSTEM_ROLES = {
  SUPER_ADMIN:{name:'Super Admin',description:'System administration',permissions:Object.keys(PERMISSIONS)},
  ADMIN:{name:'Admin',description:'Boutique operations and customer management',permissions:[
    'users.read','users.create','users.update','users.delete','dashboard.view','analytics.view','reports.export',
    'catalog.read','catalog.write','inventory.manage','orders.read','orders.update','records.approve','categories.manage','tasks.manage']},
  STAFF:{name:'Staff',description:'Assigned order review and operations',permissions:[
    'dashboard.view','catalog.read','records.approve']},
  USER:{name:'User',description:'Customer self-service',permissions:[]}
};
export const hasPermission = (principal, permission) => !!principal?.permissions?.includes(permission);
export function canManageTarget(actor, target) {
  if (!actor || !target) return false;
  if (actor.roles.includes('SUPER_ADMIN')) return true;
  if (target.roles.some(r=>['SUPER_ADMIN','ADMIN'].includes(r))) return false;
  return target.permissions.every(p=>actor.permissions.includes(p));
}

