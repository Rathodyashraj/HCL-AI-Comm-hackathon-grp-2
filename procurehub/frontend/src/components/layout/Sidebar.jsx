import { NavLink } from 'react-router-dom';

// Role-based links are added as each module is built.
const links = [{ to: '/', label: 'Home' }];

export default function Sidebar() {
  return (
    <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white md:block">
      <div className="px-5 py-4 text-lg font-semibold tracking-tight text-indigo-700">
        ProcureHub
      </div>
      <nav aria-label="Main" className="px-2">
        {links.map((link) => (
          <NavLink
            key={link.to}
            to={link.to}
            end
            className={({ isActive }) =>
              `block rounded-md px-3 py-2 text-sm ${
                isActive
                  ? 'bg-indigo-50 font-medium text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`
            }
          >
            {link.label}
          </NavLink>
        ))}
      </nav>
    </aside>
  );
}
