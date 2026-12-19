// Frontend module registry: mirrors backend modules.
// The menu shows only modules the logged-in user has permission to read.
export const navModules = [
  { key: 'dashboard', label: 'Dashboard', href: '/dashboard', permission: null },
  { key: 'crm', label: 'CRM', href: '/crm', permission: 'crm:read' },
  { key: 'recruitment', label: 'Recruitment', href: '/recruitment', permission: 'recruitment:read' },
  { key: 'finance', label: 'Finance', href: '/finance', permission: 'finance:read' },
  { key: 'erp', label: 'ERP', href: '/erp', permission: 'erp:read' },
  { key: 'admin', label: 'Users & Roles', href: '/admin', permission: 'users:manage' },
] as const;
