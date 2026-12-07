// Sidebar links and who may open them. App.jsx uses the same roles for its route guards.
// More items are added as each module is built.
export const NAV_ITEMS = [
  { to: '/catalog', label: 'Catalogue', roles: ['BUYER'] },
  { to: '/approvals', label: 'Approvals', roles: ['APPROVER', 'MANAGER'] },
  { to: '/invoices', label: 'Invoices', roles: ['FINANCE'] },
  { to: '/admin/documents', label: 'Documents', roles: ['ADMIN'] },
];

export const rolesFor = (path) => NAV_ITEMS.find((item) => item.to === path)?.roles;
