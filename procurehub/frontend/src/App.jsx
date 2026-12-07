import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppShell from './components/layout/AppShell.jsx';
import { rolesFor } from './components/layout/navItems.js';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import ForbiddenPage from './pages/ForbiddenPage.jsx';
import PlaceholderPage from './pages/PlaceholderPage.jsx';

/** "/" sends each user to their role's home page. */
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user.home} replace />;
}

/** A route that only the roles listed for `path` in navItems.js may open. */
const guarded = (path, element) => (
  <ProtectedRoute roles={rolesFor(path)}>{element}</ProtectedRoute>
);

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        element={
          <ProtectedRoute>
            <AppShell />
          </ProtectedRoute>
        }
      >
        <Route index element={<HomeRedirect />} />
        <Route path="forbidden" element={<ForbiddenPage />} />
        <Route
          path="catalog"
          element={guarded('/catalog', <PlaceholderPage title="Catalogue" phase={3} />)}
        />
        <Route
          path="approvals"
          element={guarded('/approvals', <PlaceholderPage title="Approvals" phase={5} />)}
        />
        <Route
          path="invoices"
          element={guarded('/invoices', <PlaceholderPage title="Invoices" phase={6} />)}
        />
        <Route
          path="admin/documents"
          element={guarded('/admin/documents', <PlaceholderPage title="Documents" phase={9} />)}
        />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
