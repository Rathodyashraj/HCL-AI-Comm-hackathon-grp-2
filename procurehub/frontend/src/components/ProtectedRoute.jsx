import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { hasAnyRole, useAuth } from '../context/AuthContext.jsx';
import Spinner from './ui/Spinner.jsx';

/**
 * Signed-out users go to /login (and come back afterwards).
 * Signed-in users without one of `roles` go to the 403 page.
 * The server checks roles again on every API call; this guard is only for navigation.
 */
export default function ProtectedRoute({ roles, children }) {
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
  if (roles && !hasAnyRole(user, roles)) {
    return <Navigate to="/forbidden" replace state={{ from: location.pathname }} />;
  }
  return children ?? <Outlet />;
}
