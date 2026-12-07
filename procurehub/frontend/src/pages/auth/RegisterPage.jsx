import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { registerOrganization } from '../../api/auth.js';
import { errorMessage, fieldErrors } from '../../api/client.js';
import Alert from '../../components/ui/Alert.jsx';
import Button from '../../components/ui/Button.jsx';
import Input from '../../components/ui/Input.jsx';
import Select from '../../components/ui/Select.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import {
  COMPANY_TYPES,
  PASSWORD_RULES,
  PAYMENT_TERMS,
  STATE_NAMES,
  gstinError,
  normaliseMobile,
  stateForGstin,
  validateAdmin,
  validateCompany,
} from '../../utils/validators.js';
import AuthLayout from './AuthLayout.jsx';

const STEPS = ['Company', 'Administrator', 'Review'];

const EMPTY_FORM = {
  company: {
    legalName: '',
    companyType: '',
    gstin: '',
    pan: '',
    state: '',
    address: '',
    paymentTermsDays: '30',
  },
  admin: { name: '', email: '', mobile: '', password: '', confirmPassword: '' },
};

/** "company.gstin" -> "company-gstin" (DOM id). */
const idOf = (key) => key.replace('.', '-');
const stepOf = (key) => (key.startsWith('company.') ? 0 : 1);
const companyTypeLabel = (value) => COMPANY_TYPES.find((t) => t.value === value)?.label ?? value;

export default function RegisterPage() {
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(EMPTY_FORM);
  const [touched, setTouched] = useState({}); // fields the user has left at least once
  const [attempted, setAttempted] = useState({}); // steps where "Next" was pressed
  const [serverErrors, setServerErrors] = useState({});
  const [serverMessage, setServerMessage] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);

  const liveErrors = useMemo(
    () => ({ ...validateCompany(form.company), ...validateAdmin(form.admin) }),
    [form],
  );

  /** The message to show under a field right now (inline validation). */
  const errorFor = (key) => {
    if (serverErrors[key]) return serverErrors[key];
    return touched[key] || attempted[stepOf(key)] ? liveErrors[key] : undefined;
  };

  function update(key, value) {
    const [section, field] = key.split('.');
    const next = { ...form, [section]: { ...form[section], [field]: value } };

    // A valid GSTIN fills the PAN (characters 3 to 12) and state when they are still empty.
    if (key === 'company.gstin' && !gstinError(value)) {
      if (!form.company.pan) next.company.pan = value.slice(2, 12);
      if (!form.company.state) next.company.state = stateForGstin(value);
    }
    setForm(next);
    if (serverErrors[key]) setServerErrors(({ [key]: _removed, ...rest }) => rest);
  }

  /** Props shared by every field: id, value, change, blur and error. */
  const bind = (key, { upper = false } = {}) => {
    const [section, field] = key.split('.');
    return {
      id: idOf(key),
      name: key,
      value: form[section][field],
      error: errorFor(key),
      onChange: (e) => update(key, upper ? e.target.value.toUpperCase().trim() : e.target.value),
      // Leaving a field shows its error only once something was typed. Otherwise the error for
      // the auto-focused first field would appear on mousedown of "Next" and push the button
      // away before the click lands. Empty fields get their errors when Next is pressed.
      onBlur: (e) => {
        if (e.target.value !== '') setTouched((t) => ({ ...t, [key]: true }));
      },
    };
  };

  function stepErrors(s) {
    return Object.keys(liveErrors).filter((key) => stepOf(key) === s);
  }

  function goNext(e) {
    e.preventDefault();
    setAttempted((a) => ({ ...a, [step]: true }));
    const invalid = stepErrors(step);
    if (invalid.length) {
      document.getElementById(idOf(invalid[0]))?.focus();
      return;
    }
    setStep(step + 1);
  }

  async function submit() {
    setSubmitting(true);
    setServerMessage(null);
    try {
      const { confirmPassword: _confirmPassword, ...admin } = form.admin; // not sent to the server
      const body = {
        company: { ...form.company, paymentTermsDays: Number(form.company.paymentTermsDays) },
        admin: { ...admin, email: admin.email.trim(), mobile: normaliseMobile(admin.mobile) },
      };
      setResult(await registerOrganization(body));
    } catch (err) {
      const fields = fieldErrors(err);
      setServerErrors(fields);
      setServerMessage(errorMessage(err));
      const keys = Object.keys(fields);
      if (keys.length) setStep(Math.min(...keys.map(stepOf)));
    } finally {
      setSubmitting(false);
    }
  }

  if (result) return <RegistrationResult result={result} />;

  return (
    <AuthLayout
      wide
      title="Register your company"
      subtitle="Set up your company account. It takes about two minutes."
    >
      <StepIndicator step={step} />

      <div className="mt-6 grid gap-8 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {serverMessage && (
            <Alert tone="error" className="mb-4">
              {serverMessage}
            </Alert>
          )}

          {step === 0 && (
            <form onSubmit={goNext} noValidate className="grid gap-4 sm:grid-cols-2">
              <Input
                {...bind('company.legalName')}
                label="Legal name"
                hint="Exactly as on the GST certificate."
                required
                className="sm:col-span-2"
                autoFocus
              />
              <Select
                {...bind('company.companyType')}
                label="Company type"
                options={COMPANY_TYPES}
                required
              />
              <Select
                {...bind('company.paymentTermsDays')}
                label="Payment terms"
                options={PAYMENT_TERMS.map((d) => ({ value: String(d), label: `Net ${d} days` }))}
                required
              />
              <Input
                {...bind('company.gstin', { upper: true })}
                label="GSTIN"
                hint="15 characters, for example 36ABCDE1234F1Z5."
                maxLength={15}
                autoComplete="off"
                spellCheck={false}
                required
              />
              <Input
                {...bind('company.pan', { upper: true })}
                label="PAN"
                hint="Must match characters 3 to 12 of the GSTIN."
                maxLength={10}
                autoComplete="off"
                spellCheck={false}
                required
              />
              <Select
                {...bind('company.state')}
                label="State"
                options={STATE_NAMES.map((s) => ({ value: s, label: s }))}
                hint="Must match the GSTIN state code."
                required
                className="sm:col-span-2"
              />
              <Textarea
                {...bind('company.address')}
                label="Registered address"
                required
                className="sm:col-span-2"
              />
              <div className="flex justify-end sm:col-span-2">
                <Button type="submit">Next: administrator</Button>
              </div>
            </form>
          )}

          {step === 1 && (
            <form onSubmit={goNext} noValidate className="grid gap-4 sm:grid-cols-2">
              <Input
                {...bind('admin.name')}
                label="Full name"
                autoComplete="name"
                required
                autoFocus
              />
              <Input
                {...bind('admin.mobile')}
                label="Mobile"
                type="tel"
                autoComplete="tel"
                hint="10-digit Indian mobile number."
                required
              />
              <Input
                {...bind('admin.email')}
                label="Work email"
                type="email"
                autoComplete="email"
                hint="You will sign in with this email."
                required
                className="sm:col-span-2"
              />
              <div>
                <Input
                  {...bind('admin.password')}
                  label="Password"
                  type="password"
                  autoComplete="new-password"
                  required
                />
                <PasswordChecklist password={form.admin.password} />
              </div>
              <Input
                {...bind('admin.confirmPassword')}
                label="Confirm password"
                type="password"
                autoComplete="new-password"
                required
              />
              <div className="flex justify-between sm:col-span-2">
                <Button variant="secondary" onClick={() => setStep(0)}>
                  Back
                </Button>
                <Button type="submit">Next: review</Button>
              </div>
            </form>
          )}

          {step === 2 && (
            <ReviewStep
              form={form}
              onEdit={setStep}
              onBack={() => setStep(1)}
              onSubmit={submit}
              submitting={submitting}
            />
          )}
        </div>

        <WhatHappensNext />
      </div>

      <p className="mt-8 text-center text-sm text-slate-600">
        Already registered?{' '}
        <Link to="/login" className="font-medium text-indigo-700 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}

function StepIndicator({ step }) {
  return (
    <ol className="flex flex-wrap gap-2 text-sm" aria-label="Registration steps">
      {STEPS.map((label, i) => (
        <li
          key={label}
          aria-current={i === step ? 'step' : undefined}
          className={`flex items-center gap-2 rounded-full px-3 py-1 ${
            i === step
              ? 'bg-indigo-600 text-white'
              : i < step
                ? 'bg-indigo-50 text-indigo-700'
                : 'bg-slate-100 text-slate-500'
          }`}
        >
          <span className="font-semibold">{i + 1}</span> {label}
        </li>
      ))}
    </ol>
  );
}

function PasswordChecklist({ password }) {
  return (
    <ul className="mt-2 space-y-0.5 text-xs" aria-label="Password rules">
      {PASSWORD_RULES.map((rule) => {
        const ok = rule.test(password);
        return (
          <li key={rule.label} className={ok ? 'text-green-700' : 'text-slate-500'}>
            <span aria-hidden="true">{ok ? '✓' : '○'}</span> {rule.label}
            <span className="sr-only">{ok ? ' (done)' : ' (missing)'}</span>
          </li>
        );
      })}
    </ul>
  );
}

function ReviewStep({ form, onEdit, onBack, onSubmit, submitting }) {
  const { company, admin } = form;
  const rows = [
    [
      'Company',
      [
        ['Legal name', company.legalName],
        ['Company type', companyTypeLabel(company.companyType)],
        ['GSTIN', company.gstin],
        ['PAN', company.pan],
        ['State', company.state],
        ['Address', company.address],
        ['Payment terms', `Net ${company.paymentTermsDays} days`],
      ],
      0,
    ],
    [
      'Administrator',
      [
        ['Name', admin.name],
        ['Email', admin.email.trim()],
        ['Mobile', normaliseMobile(admin.mobile)],
        ['Access', 'Admin and Buyer'],
      ],
      1,
    ],
  ];

  return (
    <div className="space-y-6">
      {rows.map(([title, items, stepIndex]) => (
        <section key={title} className="rounded-md border border-slate-200">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-2">
            <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
            <Button variant="ghost" onClick={() => onEdit(stepIndex)}>
              Edit<span className="sr-only"> {title.toLowerCase()} details</span>
            </Button>
          </div>
          <dl className="divide-y divide-slate-100 text-sm">
            {items.map(([label, value]) => (
              <div key={label} className="grid grid-cols-3 gap-4 px-4 py-2">
                <dt className="text-slate-500">{label}</dt>
                <dd className="col-span-2 break-words text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
      <div className="flex justify-between">
        <Button variant="secondary" onClick={onBack} disabled={submitting}>
          Back
        </Button>
        <Button onClick={onSubmit} loading={submitting}>
          Register company
        </Button>
      </div>
    </div>
  );
}

function WhatHappensNext() {
  return (
    <aside className="h-fit rounded-md border border-indigo-100 bg-indigo-50/60 p-5 text-sm text-slate-700">
      <h2 className="font-semibold text-slate-900">What happens next</h2>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>We check your GSTIN, legal name and state against the GST registry.</li>
        <li>
          If they match, your company is verified straight away and you see your contract prices.
        </li>
        <li>
          If not, your company stays <strong>pending verification</strong>. You can still sign in
          and browse list prices, but you cannot submit requisitions until it is verified.
        </li>
        <li>You become the company admin and can add buyers, approvers and finance users.</li>
      </ol>
    </aside>
  );
}

function RegistrationResult({ result }) {
  const { organization, user } = result;
  const active = organization.status === 'ACTIVE';
  return (
    <AuthLayout title="Registration received" subtitle={organization.legalName}>
      <div className="space-y-4">
        {active ? (
          <Alert tone="success" title="Your company is verified">
            The GST registry matched your details. Sign in as {user.email} to start buying at your
            contract prices.
          </Alert>
        ) : (
          <Alert tone="warning" title="Pending verification">
            {organization.verificationNote} You can sign in now and browse list prices. Submitting
            requisitions unlocks once your company is verified.
          </Alert>
        )}
        <p className="text-sm text-slate-600">
          Company code: <span className="font-mono font-medium">{organization.orgCode}</span>
        </p>
        <Link
          to="/login"
          className="inline-flex w-full items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
        >
          Go to sign in
        </Link>
      </div>
    </AuthLayout>
  );
}
