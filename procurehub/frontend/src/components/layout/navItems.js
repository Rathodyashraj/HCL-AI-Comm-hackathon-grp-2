// Sidebar links and who may open them. App.jsx uses the same rules for its route guards.
// An item is open to users with one of `roles`, or to approvers with one of `titles`.
export const NAV_ITEMS = [
  { to: '/catalog', label: 'Catalogue', roles: ['BUYER'] },
  { to: '/assistant', label: 'Buying assistant', roles: ['BUYER'] },
  { to: '/cart', label: 'Cart', roles: ['BUYER'] },
  { to: '/requisitions', label: 'Requisitions', roles: ['BUYER'] },
  { to: '/approvals', label: 'Approvals', roles: ['APPROVER', 'MANAGER'] },
  { to: '/orders', label: 'Purchase orders', roles: ['BUYER', 'FINANCE'] },
  { to: '/invoices', label: 'Invoices', roles: ['FINANCE'], titles: ['FINANCE_CONTROLLER', 'CFO'] },
  {
    to: '/ask',
    label: 'Ask ProcureHub',
    roles: ['BUYER', 'APPROVER', 'MANAGER', 'FINANCE', 'ADMIN'],
  },
  { to: '/admin/documents', label: 'Documents', roles: ['ADMIN'] },
];

export const accessFor = (path) => {
  const item = NAV_ITEMS.find((i) => i.to === path);
  return { roles: item?.roles, titles: item?.titles };
};

/** True when the user may open a nav item (the server checks again on every call). */
export function canOpen(user, { roles, titles }) {
  if (!roles) return true;
  if (roles.some((r) => user?.roles?.includes(r))) return true;
  return Boolean(titles && user?.roles?.includes('APPROVER') && titles.includes(user.title));
}
