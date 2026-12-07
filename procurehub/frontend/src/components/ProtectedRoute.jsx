import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { canOpen } from './layout/navItems.js';
import Spinner from './ui/Spinner.jsx';

/**
 * Signed-out users go to /login (and come back afterwards).
 * Signed-in users without one of `roles` (or, for approvers, one of `titles`) go to the 403 page.
 * The server checks roles again on every API call; this guard is only for navigation.
 */
export default function ProtectedRoute({ roles, titles, children }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Spinner label="Loading your session" />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!canOpen(user, { roles, titles })) {
    return <Navigate to="/forbidden" replace state={{ from: location.pathname }} />;
  }
  return children ?? <Outlet />;
}
