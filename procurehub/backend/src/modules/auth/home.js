// Where each role lands after sign-in (pure). The first matching role wins, so a company's
// first user (ADMIN + BUYER) starts in the catalogue.
const HOMES = [
  ['BUYER', '/catalog'],
  ['APPROVER', '/approvals'],
  ['MANAGER', '/approvals'],
  ['FINANCE', '/invoices'],
  ['ADMIN', '/admin/documents'],
];

export function homeFor(roles = []) {
  const match = HOMES.find(([role]) => roles.includes(role));
  return match ? match[1] : '/';
}
