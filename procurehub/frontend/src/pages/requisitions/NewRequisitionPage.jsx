import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { getCart } from '../../api/cart.js';
import { errorMessage, fieldErrors } from '../../api/client.js';
import {
  createRequisition,
  getFormOptions,
  previewCart,
  submitRequisition,
} from '../../api/requisitions.js';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatINR } from '../../utils/formatINR.js';
import Alert from '../../components/ui/Alert.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Input from '../../components/ui/Input.jsx';
import Select from '../../components/ui/Select.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import {
  BudgetPanel,
  OrderLines,
  RoutePanel,
  Totals,
  Warnings,
} from '../../components/requisitions/PreviewPanels.jsx';

/** Client-side checks for instant messages; the server checks everything again. */
function validate(form, today) {
  const errors = {};
  if (!form.costCenterId) errors.costCenterId = 'Choose a cost center.';
  if (form.deliveryLocation.trim().length < 5)
    errors.deliveryLocation = 'Enter the delivery location.';
  if (!form.requiredBy) errors.requiredBy = 'Choose a required-by date.';
  else if (form.requiredBy < today)
    errors.requiredBy = 'The required-by date cannot be in the past.';
  if (form.justification.trim().length < 10) {
    errors.justification = 'Explain why this is needed (at least 10 characters).';
  }
  return errors;
}

export default function NewRequisitionPage() {
  const navigate = useNavigate();
  const [options, setOptions] = useState(null);
  const [cartEmpty, setCartEmpty] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [form, setForm] = useState(null);
  const [touched, setTouched] = useState({});
  const [attempted, setAttempted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [preview, setPreview] = useState(null);
  const [previewError, setPreviewError] = useState(null);
  const [saving, setSaving] = useState(null); // 'draft' | 'submit'
  const [saveError, setSaveError] = useState(null);

  useEffect(() => {
    Promise.all([getFormOptions(), getCart()])
      .then(([opts, cart]) => {
        setOptions(opts);
        setCartEmpty(cart.lines.length === 0);
        setForm({
          costCenterId: opts.defaultCostCenterId ?? '',
          deliveryLocation: '',
          requiredBy: opts.defaultRequiredBy,
          justification: '',
        });
      })
      .catch((err) => setLoadError(errorMessage(err)));
  }, []);

  // Live preview whenever the cost center, location or date changes.
  const previewInput = useDebouncedValue(
    form && {
      costCenterId: form.costCenterId,
      deliveryLocation: form.deliveryLocation.trim(),
      requiredBy: form.requiredBy,
    },
    350,
  );
  const previewKey = JSON.stringify(previewInput);
  useEffect(() => {
    if (!previewInput?.costCenterId || cartEmpty) return undefined;
    const controller = new AbortController();
    setPreviewError(null);
    previewCart(
      {
        costCenterId: previewInput.costCenterId,
        deliveryLocation:
          previewInput.deliveryLocation.length >= 5 ? previewInput.deliveryLocation : undefined,
        requiredBy: previewInput.requiredBy || undefined,
      },
      { signal: controller.signal },
    )
      .then(setPreview)
      .catch((err) => {
        if (!controller.signal.aborted) setPreviewError(errorMessage(err));
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [previewKey, cartEmpty]);

  if (loadError) return <Alert tone="error">{loadError}</Alert>;
  if (!options || !form) return <Spinner label="Loading" />;
  if (cartEmpty) {
    return (
      <Card className="max-w-lg text-center">
        <h1 className="text-xl font-semibold text-slate-900">New requisition</h1>
        <p className="mt-2 text-slate-600">
          Your cart is empty. Add items before creating a requisition.
        </p>
        <Link
          to="/catalog"
          className="mt-4 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
        >
          Browse the catalogue
        </Link>
      </Card>
    );
  }

  const clientErrors = validate(form, options.today);
  const errorFor = (key) =>
    serverErrors[key] ?? (touched[key] || attempted ? clientErrors[key] : undefined);
  const set = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setServerErrors(({ [key]: _gone, ...rest }) => rest);
  };
  const blur = (key) => () => setTouched((t) => ({ ...t, [key]: true }));

  async function save(andSubmit) {
    setAttempted(true);
    setSaveError(null);
    const firstInvalid = Object.keys(clientErrors)[0];
    if (firstInvalid) {
      document.getElementById(`req-${firstInvalid}`)?.focus();
      return;
    }
    setSaving(andSubmit ? 'submit' : 'draft');
    let draft;
    try {
      draft = await createRequisition({
        ...form,
        deliveryLocation: form.deliveryLocation.trim(),
        justification: form.justification.trim(),
      });
    } catch (err) {
      setServerErrors(fieldErrors(err));
      setSaveError(errorMessage(err));
      setSaving(null);
      return;
    }
    if (!andSubmit) {
      navigate(`/requisitions/${draft.id}`, {
        state: { notice: 'Draft saved. Your cart has been moved to this requisition.' },
      });
      return;
    }
    try {
      const submitted = await submitRequisition(draft.id);
      const notice = submitted.autoApproved
        ? `${submitted.reqNo} was auto-approved.`
        : `${submitted.reqNo} was submitted. It is waiting for the ${submitted.currentStep?.label}.`;
      navigate(`/requisitions/${draft.id}`, { state: { notice } });
    } catch (err) {
      // The draft exists; show it with the reason it could not be submitted.
      navigate(`/requisitions/${draft.id}`, { state: { error: errorMessage(err) } });
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <Link to="/cart" className="text-sm font-medium text-indigo-700 hover:underline">
          ← Back to cart
        </Link>
        <h1 className="mt-2 text-xl font-semibold text-slate-900">New requisition</h1>
        <p className="text-sm text-slate-600">
          Check the budget and approval route before you submit. Your cart becomes this requisition.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Details">
            <form
              noValidate
              onSubmit={(e) => e.preventDefault()}
              className="grid gap-4 sm:grid-cols-2"
            >
              <Select
                id="req-costCenterId"
                label="Cost center"
                required
                value={form.costCenterId}
                onChange={set('costCenterId')}
                onBlur={blur('costCenterId')}
                error={errorFor('costCenterId')}
                options={options.costCenters.map((c) => ({
                  value: c.id,
                  label: `${c.code} · ${c.name} (${formatINR(c.remaining)} left)`,
                }))}
              />
              <Input
                id="req-requiredBy"
                label="Required by"
                type="date"
                required
                min={options.today}
                value={form.requiredBy}
                onChange={set('requiredBy')}
                onBlur={blur('requiredBy')}
                error={errorFor('requiredBy')}
              />
              <Input
                id="req-deliveryLocation"
                label="Delivery location"
                required
                list="req-locations"
                className="sm:col-span-2"
                hint="Pick a known address or type a new one."
                value={form.deliveryLocation}
                onChange={set('deliveryLocation')}
                onBlur={blur('deliveryLocation')}
                error={errorFor('deliveryLocation')}
              />
              <datalist id="req-locations">
                {options.locations.map((l) => (
                  <option key={l} value={l} />
                ))}
              </datalist>
              <Textarea
                id="req-justification"
                label="Justification"
                required
                className="sm:col-span-2"
                hint="Why is this needed? Approvers read this first."
                value={form.justification}
                onChange={set('justification')}
                onBlur={blur('justification')}
                error={errorFor('justification')}
              />
            </form>
          </Card>

          <Card title="Order summary">
            {previewError && <Alert tone="error">{previewError}</Alert>}
            {!preview && !previewError && <Spinner label="Pricing your order" />}
            {preview && (
              <>
                <OrderLines lines={preview.lines} />
                <Totals {...preview} />
              </>
            )}
          </Card>
        </div>

        <div className="space-y-5">
          {preview && (
            <>
              <Warnings warnings={preview.warnings} blockers={preview.blockers} />
              <BudgetPanel budget={preview.budget} subtotal={preview.subtotal} />
              <RoutePanel route={preview.route} />
            </>
          )}
          <Card>
            {saveError && (
              <Alert tone="error" className="mb-3">
                {saveError}
              </Alert>
            )}
            <div className="flex flex-col gap-2">
              <Button
                onClick={() => save(true)}
                loading={saving === 'submit'}
                disabled={Boolean(saving) || !preview?.canSubmit}
              >
                Submit for approval
              </Button>
              <Button
                variant="secondary"
                onClick={() => save(false)}
                loading={saving === 'draft'}
                disabled={Boolean(saving)}
              >
                Save as draft
              </Button>
            </div>
            {preview && !preview.canSubmit && (
              <p className="mt-2 text-xs text-red-700">
                Fix the problem above to submit. You can still save a draft.
              </p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
