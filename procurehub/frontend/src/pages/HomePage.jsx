import { useEffect, useState } from 'react';
import { getHealth } from '../api/health.js';

// Temporary landing page for Phase 0: proves the frontend can reach the API.
export default function HomePage() {
  const [status, setStatus] = useState('checking');

  useEffect(() => {
    let cancelled = false;
    getHealth()
      .then((data) => !cancelled && setStatus(data.status))
      .catch(() => !cancelled && setStatus('unreachable'));
    return () => {
      cancelled = true;
    };
  }, []);

  const tone =
    status === 'ok'
      ? 'bg-green-100 text-green-800'
      : status === 'checking'
        ? 'bg-slate-100 text-slate-700'
        : 'bg-red-100 text-red-800';

  return (
    <section className="max-w-xl rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold">Welcome to ProcureHub</h1>
      <p className="mt-2 text-sm text-slate-600">B2B procurement for contract buying.</p>
      <p className="mt-4">
        <span
          role="status"
          className={`inline-block rounded-full px-3 py-1 text-sm font-medium ${tone}`}
        >
          API: {status}
        </span>
      </p>
    </section>
  );
}
