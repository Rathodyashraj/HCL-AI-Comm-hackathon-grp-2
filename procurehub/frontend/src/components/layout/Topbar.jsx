import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Button from '../ui/Button.jsx';
import NotificationBell from './NotificationBell.jsx';

const ROLE_LABELS = {
  BUYER: 'Buyer',
  APPROVER: 'Approver',
  FINANCE: 'Finance',
  MANAGER: 'Manager',
  ADMIN: 'Admin',
};
const TITLE_LABELS = {
  DEPT_HEAD: 'Department head',
  FINANCE_CONTROLLER: 'Finance controller',
  CFO: 'CFO',
  PROCUREMENT_MANAGER: 'Procurement manager',
};

export default function Topbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const role = user.title
    ? TITLE_LABELS[user.title]
    : user.roles.map((r) => ROLE_LABELS[r]).join(' + ');

  async function handleLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  return (
    <header className="flex h-14 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:gap-4 sm:px-6">
      <span className="font-semibold text-indigo-700 md:hidden">ProcureHub</span>
      <span className="hidden truncate text-sm text-slate-500 md:block">
        {user.organization.legalName}
      </span>
      <div className="flex items-center gap-3">
        <NotificationBell />
        <div className="hidden text-right leading-tight sm:block">
          <p className="text-sm font-medium text-slate-800">{user.name}</p>
          <p className="text-xs text-slate-500">{role}</p>
        </div>
        <Button variant="secondary" onClick={handleLogout}>
          Sign out
        </Button>
      </div>
    </header>
  );
}
