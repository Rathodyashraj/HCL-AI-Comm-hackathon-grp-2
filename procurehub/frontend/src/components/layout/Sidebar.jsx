import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { NAV_ITEMS, canOpen } from './navItems.js';

export default function Sidebar() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => canOpen(user, item));

  return (
    <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white md:block">
      <div className="px-5 py-4 text-lg font-semibold tracking-tight text-indigo-700">
        ProcureHub
      </div>
      <nav aria-label="Main" className="space-y-1 px-2">
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              `block rounded-md px-3 py-2 text-sm ${
                isActive
                  ? 'bg-indigo-50 font-medium text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}

/** Below the md breakpoint the sidebar is hidden; this scrollable bar replaces it. */
export function MobileNav() {
  const { user } = useAuth();
  const items = NAV_ITEMS.filter((item) => canOpen(user, item));
  return (
    <nav
      aria-label="Main"
      className="flex gap-1 overflow-x-auto border-b border-slate-200 bg-white px-3 py-2 md:hidden"
    >
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            `whitespace-nowrap rounded-md px-3 py-1.5 text-sm ${
              isActive
                ? 'bg-indigo-50 font-medium text-indigo-700'
                : 'text-slate-600 hover:bg-slate-100'
            }`
          }
        >
          {item.label}
        </NavLink>
      ))}
    </nav>
  );
}
