import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { errorMessage, fieldErrors } from '../../api/client.js';
import {
  getInvoiceSummary,
  listInvoices,
  releaseInvoice,
  resolveInvoice,
} from '../../api/invoices.js';
import { formatINR } from '../../utils/formatINR.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import Pagination from '../../components/ui/Pagination.jsx';

const STATUS = {
  MATCHED: ['green', 'Matched'],
  MATCHED_PARTIAL: ['green', 'Matched partial'],
  ON_HOLD: ['red', 'On hold'],
  RELEASED: ['gray', 'Released'],
  PENDING_MATCH: ['gray', 'Pending match'],
};
const FILTERS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'ON_HOLD', label: 'On hold' },
  { value: 'MATCHED', label: 'Matched' },
  { value: 'MATCHED_PARTIAL', label: 'Matched partial' },
  { value: 'RELEASED', label: 'Released' },
  { value: 'ALL', label: 'All' },
];

export default function InvoicesPage() {
  const [params, setParams] = useSearchParams();
  const filter = params.get('status') ?? 'OPEN';
  const page = Number(params.get('page')) || 1;
  const [summary, setSummary] = useState(null);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [s, list] = await Promise.all([
        getInvoiceSummary(),
        listInvoices({ status: filter === 'ALL' ? undefined : filter, page, size: 20 }),
      ]);
      setSummary(s);
      setData(list);
    } catch (err) {
      setError(errorMessage(err));
    }
  }, [filter, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function afterChange(text) {
    setNotice(text);
    await load();
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Invoices</h1>
        <p className="text-sm text-slate-600">
          Each invoice is matched against its purchase order and the goods received. Amounts include
          GST.
        </p>
      </div>

      {summary && (
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Tile
            label="Open"
            value={formatINR(summary.open)}
            sub={`${summary.counts.open} invoices`}
          />
          <Tile
            label="Ready to pay"
            value={formatINR(summary.readyToPay)}
            sub={`${summary.counts.readyToPay} matched`}
            tone="green"
          />
          <Tile
            label="On hold"
            value={formatINR(summary.onHold)}
            sub={`${summary.counts.onHold} need action`}
            tone={summary.counts.onHold ? 'red' : undefined}
          />
          <Tile label="Next due" value={formatDate(summary.nextDue)} sub="earliest open invoice" />
        </dl>
      )}

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <label htmlFor="inv-filter" className="block text-sm font-medium text-slate-700">
            Show
          </label>
          <select
            id="inv-filter"
            value={filter}
            onChange={(e) => {
              setExpanded(null);
              setParams(e.target.value === 'OPEN' ? {} : { status: e.target.value }, {
                replace: true,
              });
            }}
            className="mt-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {FILTERS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <Spinner label="Loading invoices" />}

      {data && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">Supplier invoices and their match result</caption>
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Invoice
                </th>
                <th scope="col" className="px-4 py-3">
                  Purchase order
                </th>
                <th scope="col" className="px-4 py-3">
                  Due
                </th>
                <th scope="col" className="px-4 py-3 text-right">
                  Amount
                </th>
                <th scope="col" className="px-4 py-3">
                  Match
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((inv) => (
                <InvoiceRows
                  key={inv.id}
                  invoice={inv}
                  open={expanded === inv.id}
                  onToggle={() => setExpanded(expanded === inv.id ? null : inv.id)}
                  onChanged={afterChange}
                />
              ))}
              {data.items.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-600">
                    No invoices to show.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Pagination
          page={data.page}
          totalPages={data.totalPages}
          total={data.total}
          label="invoices"
          onPage={(p) => {
            setExpanded(null);
            const next = new URLSearchParams(params);
            next.set('page', String(p));
            setParams(next, { replace: true });
          }}
        />
      )}
    </div>
  );
}

function Tile({ label, value, sub, tone }) {
  const color =
    tone === 'green' ? 'text-green-700' : tone === 'red' ? 'text-red-700' : 'text-slate-900';
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className={`mt-1 text-2xl font-semibold ${color}`}>{value}</dd>
      <dd className="text-xs text-slate-500">{sub}</dd>
    </div>
  );
}

function InvoiceRows({ invoice: inv, open, onToggle, onChanged }) {
  const [tone, label] = STATUS[inv.status] ?? ['gray', inv.status];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function release() {
    setBusy(true);
    setError(null);
    try {
      await releaseInvoice(inv.id);
      await onChanged(`${inv.invoiceNo} released for payment (${formatINR(inv.amount)}).`);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <tr className="align-top">
        <td className="px-4 py-3">
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            aria-controls={`inv-detail-${inv.id}`}
            className="font-medium text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
          >
            <span aria-hidden="true">{open ? '▾' : '▸'} </span>
            {inv.invoiceNo}
          </button>
          <p className="text-xs text-slate-500">
            {inv.supplier} · issued {formatDate(inv.issueDate)}
          </p>
        </td>
        <td className="px-4 py-3">
          <Link to={`/orders/${inv.purchaseOrder.id}`} className="text-indigo-700 hover:underline">
            {inv.purchaseOrder.poNo}
          </Link>
        </td>
        <td className="px-4 py-3">{formatDate(inv.dueDate)}</td>
        <td className="px-4 py-3 text-right font-medium">{formatINR(inv.amount)}</td>
        <td className="px-4 py-3">
          <Badge tone={tone}>
            {label}
            {inv.status === 'ON_HOLD' &&
              inv.varianceText &&
              inv.varianceBp > 0 &&
              ` ${inv.varianceText}`}
          </Badge>
        </td>
        <td className="px-4 py-3 text-right">
          {inv.canRelease && (
            <Button
              onClick={release}
              loading={busy}
              aria-label={`Release ${inv.invoiceNo} for payment`}
            >
              Release
            </Button>
          )}
          {inv.status === 'ON_HOLD' && !open && (
            <Button variant="secondary" onClick={onToggle}>
              Review hold
            </Button>
          )}
        </td>
      </tr>
      {error && (
        <tr>
          <td colSpan={6} className="px-4 pb-3">
            <Alert tone="error">{error}</Alert>
          </td>
        </tr>
      )}
      {open && (
        <tr id={`inv-detail-${inv.id}`}>
          <td colSpan={6} className="bg-slate-50 px-4 py-4">
            <InvoiceDetail invoice={inv} onChanged={onChanged} />
          </td>
        </tr>
      )}
    </>
  );
}

function InvoiceDetail({ invoice: inv, onChanged }) {
  return (
    <div className="space-y-4">
      {inv.holdReason && (
        <Alert tone="error" title="Why it is on hold">
          {inv.holdReason}
        </Alert>
      )}

      <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="sr-only">Three-way match for {inv.invoiceNo}</caption>
          <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-3 py-2">
                Item
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                PO qty
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Received
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Invoiced
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                PO price
              </th>
              <th scope="col" className="px-3 py-2 text-right">
                Invoice price
              </th>
              <th scope="col" className="px-3 py-2">
                Check
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {inv.lines.map((l) => (
              <tr key={l.sku}>
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-900">{l.productName}</p>
                  <p className="text-xs text-slate-500">{l.sku}</p>
                </td>
                <td className="px-3 py-2 text-right">{l.poQty}</td>
                <td className="px-3 py-2 text-right">
                  {l.received}
                  {l.goodReceived !== l.received && (
                    <span className="block text-xs text-amber-700">{l.goodReceived} good</span>
                  )}
                </td>
                <td
                  className={`px-3 py-2 text-right ${l.qtyOk ? '' : 'font-semibold text-red-700'}`}
                >
                  {l.invoiced}
                </td>
                <td className="px-3 py-2 text-right">{formatINR(l.poUnitPrice)}</td>
                <td
                  className={`px-3 py-2 text-right ${l.withinTolerance ? '' : 'font-semibold text-red-700'}`}
                >
                  {formatINR(l.unitPrice)}
                  <span className="block text-xs">{l.varianceText}</span>
                </td>
                <td className="px-3 py-2">
                  <div className="flex flex-wrap gap-1">
                    <Badge tone={l.priceOk ? 'green' : 'red'}>
                      {l.withinTolerance
                        ? 'Price OK'
                        : l.priceOk
                          ? 'Variance accepted'
                          : 'Price over 1%'}
                    </Badge>
                    <Badge tone={l.qtyOk ? 'green' : 'red'}>
                      {l.qtyOk ? 'Qty OK' : 'Qty over received'}
                    </Badge>
                    {l.backorder > 0 && <Badge tone="amber">{l.backorder} backordered</Badge>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {inv.resolutions.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">History</h3>
          <ol className="mt-2 space-y-2 text-sm">
            {inv.resolutions.map((r) => (
              <li key={r.at}>
                <span className="font-medium text-slate-900">{r.label}</span> by {r.by.name},{' '}
                {formatDateTime(r.at)}
                <span className="block text-slate-600">“{r.note}”</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {inv.releasedAt && (
        <p className="text-sm text-slate-600">
          Released by {inv.releasedBy} on {formatDateTime(inv.releasedAt)}.
        </p>
      )}

      {inv.canResolve && <ResolveForm invoice={inv} onChanged={onChanged} />}
    </div>
  );
}

function ResolveForm({ invoice: inv, onChanged }) {
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(null);

  const DONE = {
    QUERY_SUPPLIER: `Query logged for ${inv.invoiceNo}. It stays on hold until the supplier answers.`,
    REQUEST_CREDIT_NOTE: `Credit note requested for ${inv.invoiceNo}. It stays on hold until the credit note arrives.`,
    ACCEPT_VARIANCE: `Variance accepted on ${inv.invoiceNo}.`,
  };

  async function act(action) {
    setError(null);
    if (note.trim().length < 5) {
      setNoteError('Add a note explaining the action (at least 5 characters).');
      document.getElementById(`resolve-note-${inv.id}`)?.focus();
      return;
    }
    setBusy(action);
    try {
      const updated = await resolveInvoice(inv.id, action, note.trim());
      const extra =
        action !== 'ACCEPT_VARIANCE'
          ? ''
          : updated.status === 'ON_HOLD'
            ? ' It is still on hold for another reason.'
            : ' Finance can now release it for payment.';
      await onChanged(DONE[action] + extra);
    } catch (err) {
      setNoteError(fieldErrors(err).note ?? null);
      setError(errorMessage(err));
      setBusy(null);
    }
  }

  return (
    <div className="rounded-md border border-slate-200 bg-white p-4">
      <h3 className="text-sm font-semibold text-slate-900">Resolve the hold</h3>
      {error && (
        <Alert tone="error" className="mt-2">
          {error}
        </Alert>
      )}
      <Textarea
        id={`resolve-note-${inv.id}`}
        label="Note"
        rows={2}
        hint="Recorded with your name in the invoice history."
        value={note}
        onChange={(e) => {
          setNote(e.target.value);
          setNoteError(null);
        }}
        error={noteError}
        className="mt-2"
      />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          onClick={() => act('QUERY_SUPPLIER')}
          loading={busy === 'QUERY_SUPPLIER'}
          disabled={Boolean(busy)}
        >
          Query supplier
        </Button>
        <Button
          variant="secondary"
          onClick={() => act('REQUEST_CREDIT_NOTE')}
          loading={busy === 'REQUEST_CREDIT_NOTE'}
          disabled={Boolean(busy)}
        >
          Request credit note
        </Button>
        {inv.canAcceptVariance && (
          <Button
            onClick={() => act('ACCEPT_VARIANCE')}
            loading={busy === 'ACCEPT_VARIANCE'}
            disabled={Boolean(busy)}
          >
            Accept variance
          </Button>
        )}
      </div>
      {!inv.canAcceptVariance && inv.lines.some((l) => !l.withinTolerance) && (
        <p className="mt-2 text-xs text-slate-500">
          Only the Finance controller can accept a price variance.
        </p>
      )}
    </div>
  );
}
