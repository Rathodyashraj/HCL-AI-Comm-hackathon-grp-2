import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { errorMessage, fieldErrors } from '../../api/client.js';
import {
  deleteRequisition,
  getRequisition,
  previewRequisition,
  submitRequisition,
  updateRequisition,
} from '../../api/requisitions.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Input from '../../components/ui/Input.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import QuantityInput, { parseQuantity } from '../../components/ui/QuantityInput.jsx';
import RequisitionStatus from '../../components/requisitions/RequisitionStatus.jsx';
import {
  BudgetPanel,
  OrderLines,
  RoutePanel,
  Totals,
  Warnings,
} from '../../components/requisitions/PreviewPanels.jsx';

const STEP_TONES = {
  OPEN: ['indigo', 'Waiting'],
  WAITING: ['gray', 'Not started'],
  APPROVED: ['green', 'Approved'],
  REJECTED: ['red', 'Rejected'],
  SENT_BACK: ['amber', 'Sent back'],
  CANCELED: ['gray', 'Closed'],
};

export default function RequisitionDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [req, setReq] = useState(null);
  const [preview, setPreview] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [notice, setNotice] = useState(location.state?.notice ?? null);
  const [actionError, setActionError] = useState(location.state?.error ?? null);
  const [busy, setBusy] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await getRequisition(id);
      setReq(r);
      setPreview(r.canSubmit ? await previewRequisition(id) : null);
    } catch (err) {
      setLoadError(errorMessage(err));
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  async function submit() {
    setBusy('submit');
    setActionError(null);
    setNotice(null);
    try {
      const r = await submitRequisition(id);
      setNotice(
        r.autoApproved
          ? `${r.reqNo} was auto-approved.`
          : `${r.reqNo} was submitted. It is waiting for the ${r.currentStep?.label}.`,
      );
      setReq(r);
      setPreview(null);
    } catch (err) {
      setActionError(errorMessage(err));
      await load();
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm('Delete this draft? This cannot be undone.')) return;
    setBusy('delete');
    try {
      await deleteRequisition(id);
      navigate('/requisitions', { replace: true });
    } catch (err) {
      setActionError(errorMessage(err));
      setBusy(null);
    }
  }

  if (loadError) return <Alert tone="error">{loadError}</Alert>;
  if (!req) return <Spinner label="Loading requisition" />;

  const steps = req.approvalSteps.filter((s) => s.round === req.submissionRound);
  const earlierSteps = req.approvalSteps.filter((s) => s.round !== req.submissionRound);
  const shown = preview ?? req;

  return (
    <div className="space-y-5">
      <Link to="/requisitions" className="text-sm font-medium text-indigo-700 hover:underline">
        ← My requisitions
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-3 text-xl font-semibold text-slate-900">
            {req.reqNo ?? 'Draft requisition'} <RequisitionStatus status={req.status} />
          </h1>
          <p className="text-sm text-slate-600">
            {req.requester.name} · {req.costCenter.code} · created {formatDate(req.createdAt)}
            {req.submittedAt && ` · submitted ${formatDateTime(req.submittedAt)}`}
          </p>
        </div>
        {req.canEdit && !editing && (
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setEditing(true)} disabled={Boolean(busy)}>
              Edit
            </Button>
            {req.canDelete && (
              <Button
                variant="danger"
                onClick={remove}
                loading={busy === 'delete'}
                disabled={Boolean(busy)}
              >
                Delete draft
              </Button>
            )}
            <Button
              onClick={submit}
              loading={busy === 'submit'}
              disabled={Boolean(busy) || !preview?.canSubmit}
            >
              Submit for approval
            </Button>
          </div>
        )}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      {req.status === 'CHANGES_REQUESTED' && (
        <Alert tone="warning" title="Changes requested">
          An approver sent this back. Edit it and submit again.
        </Alert>
      )}

      {editing ? (
        <EditForm
          req={req}
          onCancel={() => setEditing(false)}
          onSaved={async (updated) => {
            setEditing(false);
            setReq(updated);
            setNotice('Changes saved.');
            setPreview(await previewRequisition(id));
          }}
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Card title="Details">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <Detail
                  label="Cost center"
                  value={`${req.costCenter.code} · ${req.costCenter.name}`}
                />
                <Detail label="Required by" value={formatDate(req.requiredBy)} />
                <Detail label="Delivery location" value={req.deliveryLocation} wide />
                <Detail label="Justification" value={req.justification} wide />
              </dl>
            </Card>
            <Card title="Items">
              <OrderLines lines={shown.lines} />
              <Totals {...shown} />
            </Card>
          </div>

          <div className="space-y-5">
            {preview ? (
              <>
                <Warnings warnings={preview.warnings} blockers={preview.blockers} />
                <BudgetPanel budget={preview.budget} subtotal={preview.subtotal} />
                <RoutePanel route={preview.route} />
              </>
            ) : (
              <Card title="Approvals">
                {req.autoApproved && (
                  <p className="text-sm text-green-700">
                    Auto-approved under matrix {req.approvalRuleVersion}.
                  </p>
                )}
                {steps.length > 0 && <StepList steps={steps} />}
                {!req.autoApproved && steps.length === 0 && (
                  <p className="text-sm text-slate-600">Not submitted yet.</p>
                )}
                {req.purchaseOrders.length > 0 && (
                  <p className="mt-3 text-sm">
                    Purchase order:{' '}
                    {req.purchaseOrders.map((po, i) => (
                      <span key={po.id}>
                        {i > 0 && ', '}
                        <Link
                          to={`/orders/${po.id}`}
                          className="font-medium text-indigo-700 hover:underline"
                        >
                          {po.poNo}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}
              </Card>
            )}
            {earlierSteps.length > 0 && (
              <Card title="Earlier approval round">
                <StepList steps={earlierSteps} />
              </Card>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Detail({ label, value, wide }) {
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <dt className="text-slate-500">{label}</dt>
      <dd className="mt-0.5 whitespace-pre-line text-slate-900">{value}</dd>
    </div>
  );
}

function StepList({ steps }) {
  return (
    <ol className="space-y-3">
      {steps.map((s) => {
        const [tone, label] = STEP_TONES[s.status] ?? ['gray', s.status];
        return (
          <li key={`${s.round}-${s.stepNo}`} className="text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-slate-900">
                {s.stepNo}. {s.label}
              </span>
              <span className="flex gap-1">
                <Badge tone={tone}>{label}</Badge>
                {s.overdue && <Badge tone="red">Overdue</Badge>}
              </span>
            </div>
            {s.approver && (
              <p className="text-xs text-slate-500">
                {s.approver.name}, {formatDateTime(s.decidedAt)}
              </p>
            )}
            {s.status === 'OPEN' && s.dueAt && (
              <p className="text-xs text-slate-500">Due {formatDateTime(s.dueAt)}</p>
            )}
            {s.comment && <p className="mt-1 text-xs italic text-slate-600">“{s.comment}”</p>}
          </li>
        );
      })}
    </ol>
  );
}

function EditForm({ req, onCancel, onSaved }) {
  const [form, setForm] = useState({
    deliveryLocation: req.deliveryLocation,
    requiredBy: req.requiredBy,
    justification: req.justification,
  });
  const [quantities, setQuantities] = useState(
    Object.fromEntries(req.lines.map((l) => [l.sku, String(l.quantity)])),
  );
  const [removed, setRemoved] = useState([]);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const kept = req.lines.filter((l) => !removed.includes(l.sku));

  async function save(e) {
    e.preventDefault();
    const lines = kept.map((l) => ({ sku: l.sku, quantity: parseQuantity(quantities[l.sku]) }));
    if (lines.some((l) => !l.quantity)) {
      setError('Each quantity must be a whole number from 1 to 10,000.');
      return;
    }
    if (lines.length === 0) {
      setError('Keep at least one item, or delete the draft instead.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      onSaved(
        await updateRequisition(req.id, {
          deliveryLocation: form.deliveryLocation.trim(),
          requiredBy: form.requiredBy,
          justification: form.justification.trim(),
          lines,
        }),
      );
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  return (
    <Card title="Edit requisition">
      <form onSubmit={save} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            id="edit-requiredBy"
            label="Required by"
            type="date"
            value={form.requiredBy}
            onChange={set('requiredBy')}
            error={errors.requiredBy}
          />
          <Input
            id="edit-deliveryLocation"
            label="Delivery location"
            value={form.deliveryLocation}
            onChange={set('deliveryLocation')}
            error={errors.deliveryLocation}
            className="sm:col-span-2"
          />
          <Textarea
            id="edit-justification"
            label="Justification"
            value={form.justification}
            onChange={set('justification')}
            error={errors.justification}
            className="sm:col-span-2"
          />
        </div>
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="sr-only">Items and quantities</caption>
          <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="py-2">
                Item
              </th>
              <th scope="col" className="py-2">
                Quantity
              </th>
              <th scope="col" className="py-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {kept.map((l) => (
              <tr key={l.sku}>
                <td className="py-2">
                  {l.productName} <span className="text-xs text-slate-500">{l.sku}</span>
                </td>
                <td className="py-2">
                  <QuantityInput
                    id={`edit-qty-${l.sku}`}
                    label={`Quantity of ${l.productName}`}
                    value={quantities[l.sku]}
                    onChange={(v) => setQuantities({ ...quantities, [l.sku]: v })}
                  />
                </td>
                <td className="py-2 text-right">
                  <Button variant="ghost" onClick={() => setRemoved([...removed, l.sku])}>
                    Remove<span className="sr-only"> {l.productName}</span>
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="text-xs text-slate-500">
          Prices, budget and route are worked out again when you save.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            Save changes
          </Button>
        </div>
      </form>
    </Card>
  );
}
