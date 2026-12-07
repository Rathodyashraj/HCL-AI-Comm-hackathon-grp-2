import { useState } from 'react';
import { errorMessage, fieldErrors } from '../../api/client.js';
import { recordReceipt } from '../../api/orders.js';
import { formatDate } from '../../utils/formatDate.js';
import Alert from '../ui/Alert.jsx';
import Button from '../ui/Button.jsx';
import Card from '../ui/Card.jsx';
import Input from '../ui/Input.jsx';

const isWhole = (v) => /^\d+$/.test(String(v));

/** Goods receipt form for a purchase order. Calls onRecorded({ goodsReceipt, purchaseOrder }). */
export default function ReceiptForm({ po, onRecorded }) {
  const open = po.lines.filter((l) => l.backorder > 0);
  const [rows, setRows] = useState(() =>
    Object.fromEntries(open.map((l) => [l.id, { received: '', damaged: '0', revisedDate: '' }])),
  );
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (id, key, value) => setRows({ ...rows, [id]: { ...rows[id], [key]: value } });

  /** Client checks for instant messages; the server checks everything again. */
  function validate() {
    const problems = {};
    open.forEach((l, i) => {
      const r = rows[l.id];
      const received = r.received === '' ? 0 : Number(r.received);
      if (r.received !== '' && !isWhole(r.received))
        problems[`lines.${i}.qtyReceived`] = 'Whole number';
      else if (received > l.backorder) {
        problems[`lines.${i}.qtyReceived`] =
          `At most ${l.backorder} (only ${l.backorder} still to come)`;
      }
      if (!isWhole(r.damaged || '0')) problems[`lines.${i}.qtyDamaged`] = 'Whole number';
      else if (Number(r.damaged || 0) > received)
        problems[`lines.${i}.qtyDamaged`] = 'More than received';
    });
    if (!open.some((l) => Number(rows[l.id].received) > 0)) {
      problems.form = 'Enter a received quantity for at least one line.';
    }
    return problems;
  }

  async function submit(e) {
    e.preventDefault();
    const problems = validate();
    setErrors(problems);
    setError(problems.form ?? null);
    if (Object.keys(problems).length) return;

    setSaving(true);
    try {
      const result = await recordReceipt(po.id, {
        lines: open.map((l) => ({
          poLineId: l.id,
          qtyReceived: Number(rows[l.id].received || 0),
          qtyDamaged: Number(rows[l.id].damaged || 0),
          revisedDate: rows[l.id].revisedDate || undefined,
        })),
        note: note.trim() || undefined,
      });
      onRecorded(result);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  return (
    <Card title="Record goods receipt">
      <form onSubmit={submit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">Quantities received now</caption>
            <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="py-2 pr-3">
                  Item
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Ordered
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Received so far
                </th>
                <th scope="col" className="py-2 pr-3 text-right">
                  Still to come
                </th>
                <th scope="col" className="py-2 pr-3">
                  Received now
                </th>
                <th scope="col" className="py-2 pr-3">
                  Damaged
                </th>
                <th scope="col" className="py-2">
                  New date for the rest
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {open.map((l, i) => {
                const r = rows[l.id];
                const leftAfter = l.backorder - (isWhole(r.received) ? Number(r.received) : 0);
                return (
                  <tr key={l.id} className="align-top">
                    <td className="py-2 pr-3">
                      <p className="font-medium text-slate-900">{l.productName}</p>
                      <p className="text-xs text-slate-500">
                        {l.sku} · promised {formatDate(l.revisedDate ?? l.promisedDate)}
                      </p>
                    </td>
                    <td className="py-2 pr-3 text-right">{l.qtyOrdered}</td>
                    <td className="py-2 pr-3 text-right">{l.qtyReceived}</td>
                    <td className="py-2 pr-3 text-right font-medium">{l.backorder}</td>
                    <td className="py-2 pr-3">
                      <NumberCell
                        id={`grn-received-${l.id}`}
                        label={`Received now of ${l.productName}`}
                        value={r.received}
                        max={l.backorder}
                        onChange={(v) => set(l.id, 'received', v)}
                        error={errors[`lines.${i}.qtyReceived`]}
                      />
                    </td>
                    <td className="py-2 pr-3">
                      <NumberCell
                        id={`grn-damaged-${l.id}`}
                        label={`Damaged of ${l.productName}`}
                        value={r.damaged}
                        max={l.backorder}
                        onChange={(v) => set(l.id, 'damaged', v)}
                        error={errors[`lines.${i}.qtyDamaged`]}
                      />
                    </td>
                    <td className="py-2">
                      {leftAfter > 0 ? (
                        <>
                          <label htmlFor={`grn-revised-${l.id}`} className="sr-only">
                            Supplier&apos;s new date for the remaining {l.productName}
                          </label>
                          <input
                            id={`grn-revised-${l.id}`}
                            type="date"
                            value={r.revisedDate}
                            onChange={(e) => set(l.id, 'revisedDate', e.target.value)}
                            className="w-36 rounded-md border border-slate-300 px-2 py-1.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                          />
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            Optional · {leftAfter} left
                          </p>
                          {errors[`lines.${i}.revisedDate`] && (
                            <p className="text-[11px] text-red-600">
                              {errors[`lines.${i}.revisedDate`]}
                            </p>
                          )}
                        </>
                      ) : (
                        <span className="text-xs text-slate-400">Complete</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <Input
          id="grn-note"
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="e.g. delivered by Blue Dart, 2 boxes dented"
        />
        <p className="text-xs text-slate-500">
          Damaged units count as received but not as good units for invoice matching. Report damage
          to the supplier within 48 hours of receipt.
        </p>
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Record receipt
          </Button>
        </div>
      </form>
    </Card>
  );
}

function NumberCell({ id, label, value, max, onChange, error }) {
  return (
    <span className="inline-flex flex-col">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className={`w-20 rounded-md border px-2 py-1.5 text-right text-sm focus:outline-none focus:ring-2 ${
          error
            ? 'border-red-400 focus:ring-red-200'
            : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
        }`}
      />
      {error && (
        <span id={`${id}-error`} className="mt-0.5 text-[11px] text-red-600">
          {error}
        </span>
      )}
    </span>
  );
}
