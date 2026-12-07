import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import Card from '../components/ui/Card.jsx';

export default function ForbiddenPage() {
  const { user } = useAuth();
  return (
    <Card className="mx-auto max-w-lg text-center">
      <p className="text-sm font-semibold text-red-600">403</p>
      <h1 className="mt-1 text-xl font-semibold text-slate-900">
        You do not have access to this page
      </h1>
      <p className="mt-2 text-sm text-slate-600">
        Your role does not include this area. If you need access, ask your company admin.
      </p>
      <Link
        to={user.home}
        className="mt-6 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
      >
        Go to my home page
      </Link>
    </Card>
  );
}
