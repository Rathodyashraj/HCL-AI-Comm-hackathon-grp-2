import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import AppShell from './components/layout/AppShell.jsx';
import { accessFor } from './components/layout/navItems.js';
import LoginPage from './pages/auth/LoginPage.jsx';
import RegisterPage from './pages/auth/RegisterPage.jsx';
import ForbiddenPage from './pages/ForbiddenPage.jsx';
import AskProcureHubPage from './pages/knowledge/AskProcureHubPage.jsx';
import DocumentsPage from './pages/admin/DocumentsPage.jsx';
import CatalogPage from './pages/catalog/CatalogPage.jsx';
import ProductPage from './pages/catalog/ProductPage.jsx';
import CartPage from './pages/cart/CartPage.jsx';
import NewRequisitionPage from './pages/requisitions/NewRequisitionPage.jsx';
import RequisitionListPage from './pages/requisitions/RequisitionListPage.jsx';
import RequisitionDetailPage from './pages/requisitions/RequisitionDetailPage.jsx';
import ApprovalsInboxPage from './pages/approvals/ApprovalsInboxPage.jsx';
import OrderListPage from './pages/orders/OrderListPage.jsx';
import OrderDetailPage from './pages/orders/OrderDetailPage.jsx';
import InvoicesPage from './pages/invoices/InvoicesPage.jsx';
import BuyingAssistantPage from './pages/assistant/BuyingAssistantPage.jsx';

/** "/" sends each user to their role's home page. */
function HomeRedirect() {
  const { user } = useAuth();
  return <Navigate to={user.home} replace />;
}

/** A route that only the users allowed for `path` in navItems.js may open. */
const guarded = (path, element) => <ProtectedRoute {...accessFor(path)}>{element}</ProtectedRoute>;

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
        <Route path="catalog" element={guarded('/catalog', <CatalogPage />)} />
        <Route path="catalog/:sku" element={guarded('/catalog', <ProductPage />)} />
        <Route path="assistant" element={guarded('/assistant', <BuyingAssistantPage />)} />
        <Route path="cart" element={guarded('/cart', <CartPage />)} />
        <Route path="requisitions" element={guarded('/requisitions', <RequisitionListPage />)} />
        <Route path="requisitions/new" element={guarded('/requisitions', <NewRequisitionPage />)} />
        {/* Any signed-in role may open a requisition; the server decides what each user can see. */}
        <Route path="requisitions/:id" element={<RequisitionDetailPage />} />
        <Route path="approvals" element={guarded('/approvals', <ApprovalsInboxPage />)} />
        <Route path="orders" element={guarded('/orders', <OrderListPage />)} />
        <Route path="orders/:id" element={guarded('/orders', <OrderDetailPage />)} />
        <Route path="invoices" element={guarded('/invoices', <InvoicesPage />)} />
        <Route path="ask" element={guarded('/ask', <AskProcureHubPage />)} />
        <Route path="admin/documents" element={guarded('/admin/documents', <DocumentsPage />)} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
