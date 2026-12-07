import { Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Alert from '../ui/Alert.jsx';
import Sidebar, { MobileNav } from './Sidebar.jsx';
import Topbar from './Topbar.jsx';

export default function AppShell() {
  const { user } = useAuth();
  const pending = user.organization.status !== 'ACTIVE';

  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <MobileNav />
        {pending && (
          <Alert
            tone="warning"
            title="Your company is pending GST verification"
            className="m-6 mb-0"
          >
            {user.organization.verificationNote ?? 'We are checking your GSTIN with the registry.'}{' '}
            Until then you can browse list prices, but contract prices and submitting requisitions
            are not available.
          </Alert>
        )}
        <main className="flex-1 p-4 sm:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
