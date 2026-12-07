import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage } from '../../api/client.js';
import { listRequisitions } from '../../api/requisitions.js';
import { formatINR } from '../../utils/formatINR.js';
import { formatDate } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Button from '../../components/ui/Button.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import RequisitionStatus, { STATUS } from '../../components/requisitions/RequisitionStatus.jsx';

export default function RequisitionListPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? '';
  const page = Number(params.get('page')) || 1;
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    setError(null);
    listRequisitions({ status: status || undefined, page, size: 20 })
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [status, page]);

  const go = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v ? next.set(k, String(v)) : next.delete(k);
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">My requisitions</h1>
          <p className="text-sm text-slate-600">Requisitions start from your cart.</p>
        </div>
        <div className="flex items-end gap-3">
          <div>
            <label htmlFor="req-status" className="block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="req-status"
              value={status}
              onChange={(e) => go({ status: e.target.value, page: null })}
              className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="">All</option>
              {Object.entries(STATUS).map(([value, [, label]]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <Link
            to="/cart"
            className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
          >
            New from cart
          </Link>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <Spinner label="Loading requisitions" />}

      {data && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">Your requisitions</caption>
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Requisition
                </th>
                <th scope="col" className="px-4 py-3">
                  Status
                </th>
                <th scope="col" className="px-4 py-3">
                  Cost center
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Subtotal
                </th>
                <th scope="col" className="px-4 py-3">
                  Required by
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3">
                    <Link
                      to={`/requisitions/${r.id}`}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      {r.reqNo ?? 'Draft'}
                    </Link>
                    <p className="text-xs text-slate-500">
                      {r.lineCount} item{r.lineCount === 1 ? '' : 's'} · created{' '}
                      {formatDate(r.createdAt)}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <RequisitionStatus status={r.status} />
                    {r.waitingFor && (
                      <p className="mt-1 text-xs text-slate-500">With {r.waitingFor}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">{r.costCenter}</td>
                  <td className="px-4 py-3 text-right">{formatINR(r.subtotal)}</td>
                  <td className="px-4 py-3">{formatDate(r.requiredBy)}</td>
                </tr>
              ))}
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-600">
                    No requisitions{status ? ' with this status' : ' yet'}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPages > 1 && (
        <nav
          aria-label="Pages"
          className="flex items-center justify-between text-sm text-slate-600"
        >
          <span>
            Page {data.page} of {data.totalPages}
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={page >= data.totalPages}
              onClick={() => go({ page: page + 1 })}
            >
              Next
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}
