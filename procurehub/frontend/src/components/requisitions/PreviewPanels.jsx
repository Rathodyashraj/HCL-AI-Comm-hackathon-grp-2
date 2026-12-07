// Panels that show a server-computed requisition preview: order lines, totals, budget,
// approval route and warnings. They only display numbers; they never calculate them.
import { formatINR } from '../../utils/formatINR.js';
import { formatDate } from '../../utils/formatDate.js';
import Alert from '../ui/Alert.jsx';
import Badge from '../ui/Badge.jsx';
import Card from '../ui/Card.jsx';

export function OrderLines({ lines, showSplit = true }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">
        <caption className="sr-only">Order lines</caption>
        <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
          <tr>
            <th scope="col" className="py-2 pr-4">
              Item
            </th>
            <th scope="col" className="py-2 pr-4 text-right">
              Qty
            </th>
            <th scope="col" className="py-2 pr-4 text-right">
              Unit price
            </th>
            <th scope="col" className="py-2 text-right">
              Line total
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {lines.map((l) => (
            <tr key={l.sku} className="align-top">
              <td className="py-2 pr-4">
                <p className="font-medium text-slate-900">{l.name ?? l.productName}</p>
                <p className="text-xs text-slate-500">
                  {l.sku}
                  {!l.onContract && (
                    <Badge tone="amber" className="ml-2">
                      Off-contract
                    </Badge>
                  )}
                </p>
                {showSplit && l.shipLaterQty > 0 && (
                  <p
                    className={`mt-1 text-xs ${l.lateForRequiredBy ? 'text-red-700' : 'text-amber-700'}`}
                  >
                    {l.shipNowQty} ship now, {l.shipLaterQty} on {formatDate(l.laterDate)}
                    {l.lateForRequiredBy && ' (after your required-by date)'}
                  </p>
                )}
              </td>
              <td className="py-2 pr-4 text-right">{l.quantity}</td>
              <td className="py-2 pr-4 text-right">
                {formatINR(l.unitPrice)}
                {l.onContract && l.listUnitPrice > l.unitPrice && (
                  <span className="block text-xs text-slate-400 line-through">
                    {formatINR(l.listUnitPrice)}
                  </span>
                )}
              </td>
              <td className="py-2 text-right font-medium">{formatINR(l.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Totals({ subtotal, gst, total, savings }) {
  return (
    <dl className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
      <Row label="Subtotal (excl. GST)" value={formatINR(subtotal)} />
      <Row label="GST 18%" value={formatINR(gst)} />
      <Row label="Total" value={formatINR(total)} strong />
      {savings > 0 && (
        <p className="pt-1 text-green-700">Saves {formatINR(savings)} against list prices.</p>
      )}
    </dl>
  );
}

function Row({ label, value, strong }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-semibold' : ''}`}>
      <dt className={strong ? 'text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd className="text-slate-900">{value}</dd>
    </div>
  );
}

export function BudgetPanel({ budget, subtotal }) {
  const { costCenter, annualBudget, remaining, after, withinBudget } = budget;
  // Width of the bars as a share of the annual budget (display only).
  const pct = (v) => `${Math.max(0, Math.min(100, (v / annualBudget) * 100))}%`;
  return (
    <Card title="Budget">
      <p className="text-sm text-slate-600">
        {costCenter.code} · {costCenter.name}
      </p>
      <div
        className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-200"
        role="img"
        aria-label={`Remaining ${formatINR(remaining)} of ${formatINR(annualBudget)}; this order uses ${formatINR(subtotal)}`}
      >
        <div className="flex h-full" style={{ width: pct(remaining) }}>
          <div
            className={withinBudget ? 'h-full bg-indigo-500' : 'h-full bg-red-500'}
            style={{ width: withinBudget ? `${(subtotal / remaining) * 100}%` : '100%' }}
          />
          <div className="h-full flex-1 bg-green-400" />
        </div>
      </div>
      <dl className="mt-3 space-y-1 text-sm">
        <Row label="Remaining now" value={formatINR(remaining)} />
        <Row label="This order (excl. GST)" value={formatINR(subtotal)} />
        <div
          className={`flex justify-between font-semibold ${withinBudget ? 'text-slate-900' : 'text-red-700'}`}
        >
          <dt>Remaining after</dt>
          <dd>{formatINR(after)}</dd>
        </div>
      </dl>
      <p className={`mt-2 text-sm ${withinBudget ? 'text-green-700' : 'text-red-700'}`}>
        {withinBudget ? 'Within budget.' : 'Over budget: this order cannot be submitted.'}
      </p>
    </Card>
  );
}

export function RoutePanel({ route }) {
  return (
    <Card title="Approval route">
      {route.autoApprove ? (
        <p className="text-sm text-green-700">
          Auto-approved: up to INR 50,000, all on contract and within budget. The purchase order is
          issued straight away.
        </p>
      ) : (
        <ol className="space-y-2">
          {route.steps.map((s, i) => (
            <li key={s.stepNo} className="flex items-center gap-3 text-sm">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700">
                {s.stepNo}
              </span>
              <span className="text-slate-900">{s.label}</span>
              {i === 0 && <span className="text-xs text-slate-500">first</span>}
            </li>
          ))}
        </ol>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Approval matrix version {route.version}. Values exclude GST. Each step has 48 hours.
      </p>
    </Card>
  );
}

export function Warnings({ warnings = [], blockers = [] }) {
  if (!warnings.length && !blockers.length) return null;
  return (
    <div className="space-y-2">
      {blockers.map((b) => (
        <Alert key={b.message} tone="error">
          {b.message}
        </Alert>
      ))}
      {warnings.map((w) => (
        <Alert key={w.message} tone="warning">
          {w.message}
        </Alert>
      ))}
    </div>
  );
}
