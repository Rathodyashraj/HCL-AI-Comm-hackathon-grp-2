import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { decide, getApproval, getInbox } from '../../api/approvals.js';
import { errorMessage, fieldErrors } from '../../api/client.js';
import { formatINR } from '../../utils/formatINR.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import Pagination from '../../components/ui/Pagination.jsx';
import { OrderLines, Totals } from '../../components/requisitions/PreviewPanels.jsx';

const TABS = [
  { value: 'OPEN', label: 'Waiting for me' },
  { value: 'DECIDED', label: 'Decided by me' },
];
const DECISION_LABEL = { APPROVED: 'Approved', REJECTED: 'Rejected', SENT_BACK: 'Sent back' };

function waitingText(hours) {
  if (hours === null) return '';
  if (hours < 1) return 'Waiting less than an hour';
  if (hours < 48) return `Waiting ${hours} h`;
  return `Waiting ${Math.floor(hours / 24)} days`;
}

export default function ApprovalsInboxPage() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'DECIDED' ? 'DECIDED' : 'OPEN';
  const selectedId = params.get('step');
  const page = Number(params.get('page')) || 1;
  const [inbox, setInbox] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const loadInbox = useCallback(() => {
    setError(null);
    return getInbox({ status: tab, page, size: 20 })
      .then(setInbox)
      .catch((err) => setError(errorMessage(err)));
  }, [tab, page]);

  useEffect(() => {
    setInbox(null);
    loadInbox();
  }, [loadInbox]);

  const select = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) v ? next.set(k, v) : next.delete(k);
    setParams(next, { replace: true });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Approvals</h1>
        <p className="text-sm text-slate-600">
          {inbox?.titleLabel
            ? `Requests waiting for the ${inbox.titleLabel}. Values exclude GST.`
            : 'Requests that need your decision.'}
        </p>
      </div>

      <div role="tablist" aria-label="Approval lists" className="flex gap-2">
        {TABS.map((t) => (
          <button
            key={t.value}
            type="button"
            role="tab"
            aria-selected={tab === t.value}
            onClick={() =>
              select({ tab: t.value === 'OPEN' ? null : t.value, step: null, page: null })
            }
            className={`rounded-full px-4 py-1.5 text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
              tab === t.value
                ? 'bg-indigo-600 text-white'
                : 'bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {t.label}
            {t.value === 'OPEN' && tab === 'OPEN' && inbox ? ` (${inbox.total})` : ''}
          </button>
        ))}
      </div>

      {notice && <Alert tone="success">{notice}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="lg:col-span-2">
          {!inbox && !error && <Spinner label="Loading approvals" />}
          {inbox && inbox.items.length === 0 && (
            <Card className="text-center text-sm text-slate-600">
              {tab === 'OPEN'
                ? 'Nothing is waiting for you. '
                : 'You have not decided anything yet.'}
            </Card>
          )}
          <ul className="space-y-2">
            {inbox?.items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    setNotice(null);
                    select({ step: item.id });
                  }}
                  aria-current={item.id === selectedId ? 'true' : undefined}
                  className={`w-full rounded-lg border bg-white p-4 text-left text-sm shadow-sm hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${
                    item.id === selectedId
                      ? 'border-indigo-500 ring-1 ring-indigo-500'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-slate-900">{item.requisition.reqNo}</span>
                    <span className="font-semibold text-slate-900">
                      {formatINR(item.requisition.subtotal)}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-600">
                    {item.requisition.requester} · {item.requisition.costCenter} ·{' '}
                    {item.requisition.lineCount} item{item.requisition.lineCount === 1 ? '' : 's'}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone="gray">
                      Step {item.stepNo} of {item.of}
                    </Badge>
                    {item.decision ? (
                      <Badge
                        tone={
                          item.decision.status === 'APPROVED'
                            ? 'green'
                            : item.decision.status === 'REJECTED'
                              ? 'red'
                              : 'amber'
                        }
                      >
                        {DECISION_LABEL[item.decision.status]} {formatDate(item.decision.decidedAt)}
                      </Badge>
                    ) : (
                      <>
                        <Badge tone={item.withinBudget ? 'green' : 'red'}>
                          {item.withinBudget ? 'Within budget' : 'Over budget'}
                        </Badge>
                        {item.requisition.hasOffContract && (
                          <Badge tone="amber">Off-contract</Badge>
                        )}
                        {item.overdue ? (
                          <Badge tone="red">Overdue</Badge>
                        ) : (
                          <Badge tone="gray">{waitingText(item.hoursWaiting)}</Badge>
                        )}
                      </>
                    )}
                  </div>
                </button>
              </li>
            ))}
          </ul>
          {inbox && (
            <div className="mt-3">
              <Pagination
                page={inbox.page}
                totalPages={inbox.totalPages}
                total={inbox.total}
                label="requests"
                onPage={(p) => select({ page: String(p), step: null })}
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-3">
          {selectedId ? (
            <ApprovalDetail
              key={selectedId}
              stepId={selectedId}
              onDecided={async (text) => {
                setNotice(text);
                select({ step: null });
                await loadInbox();
              }}
            />
          ) : (
            inbox?.items.length > 0 && (
              <Card className="text-sm text-slate-600">
                Choose a request on the left to review it.
              </Card>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function CheckCard({ label, check }) {
  return (
    <div
      className={`rounded-md border p-3 text-sm ${check.ok ? 'border-green-200 bg-green-50' : 'border-amber-300 bg-amber-50'}`}
    >
      <p className={`font-semibold ${check.ok ? 'text-green-800' : 'text-amber-900'}`}>
        <span aria-hidden="true">{check.ok ? '✓ ' : '! '}</span>
        {label}
        <span className="sr-only">{check.ok ? ': OK' : ': needs attention'}</span>
      </p>
      <p className="mt-1 text-slate-700">{check.message}</p>
    </div>
  );
}

function ApprovalDetail({ stepId, onDecided }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [comment, setComment] = useState('');
  const [commentError, setCommentError] = useState(null);
  const [busy, setBusy] = useState(null);
  const [actionError, setActionError] = useState(null);

  useEffect(() => {
    getApproval(stepId)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [stepId]);

  async function act(decision) {
    setActionError(null);
    setCommentError(null);
    if (decision !== 'APPROVE' && !comment.trim()) {
      setCommentError(
        decision === 'REJECT'
          ? 'Add a comment to say why you are rejecting this requisition.'
          : 'Add a comment to say what the buyer should change.',
      );
      document.getElementById('approval-comment')?.focus();
      return;
    }
    setBusy(decision);
    try {
      const res = await decide(stepId, decision, comment.trim() || undefined);
      const r = res.requisition;
      const text =
        decision === 'REJECT'
          ? `${r.reqNo} rejected. The buyer has been told why.`
          : decision === 'SEND_BACK'
            ? `${r.reqNo} sent back to the buyer for changes.`
            : r.status === 'ORDERED'
              ? `${r.reqNo} approved. Purchase order ${r.purchaseOrders.map((p) => p.poNo).join(', ')} issued.`
              : `${r.reqNo} approved. It is now with the ${r.currentStep?.label}.`;
      await onDecided(text);
    } catch (err) {
      setCommentError(fieldErrors(err).comment ?? null);
      setActionError(errorMessage(err));
      setBusy(null);
    }
  }

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!data) return <Spinner label="Loading request" />;

  const { requisition: r, step, checks } = data;
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{r.reqNo}</h2>
            <p className="text-sm text-slate-600">
              {r.requester.name} · {r.costCenter.code} · submitted {formatDateTime(r.submittedAt)}
            </p>
          </div>
          <div className="text-right">
            <p className="text-lg font-semibold text-slate-900">{formatINR(r.subtotal)}</p>
            <p className="text-xs text-slate-500">excl. GST · {formatINR(r.total)} incl.</p>
          </div>
        </div>
        <p className="mt-3 text-sm text-slate-600">
          Step {step.stepNo} of {step.of}: {step.label}
          {step.status === 'OPEN' && step.dueAt && ` · due ${formatDateTime(step.dueAt)}`}
          {step.overdue && (
            <Badge tone="red" className="ml-2">
              Overdue
            </Badge>
          )}
        </p>
        <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Required by</dt>
            <dd className="text-slate-900">{formatDate(r.requiredBy)}</dd>
          </div>
          <div>
            <dt className="text-slate-500">Deliver to</dt>
            <dd className="text-slate-900">{r.deliveryLocation}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">Justification</dt>
            <dd className="whitespace-pre-line text-slate-900">{r.justification}</dd>
          </div>
        </dl>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2">
        <CheckCard label="Budget" check={checks.budget} />
        <CheckCard label="Contract" check={checks.contract} />
        <CheckCard label="Delivery" check={checks.delivery} />
        <CheckCard label="Duplicate order" check={checks.duplicates} />
      </div>

      <Card title="Items">
        <OrderLines lines={r.lines} />
        <Totals {...r} />
      </Card>

      {r.approvalSteps.length > 1 && (
        <Card title="Approval route">
          <ol className="space-y-1 text-sm">
            {r.approvalSteps
              .filter((s) => s.round === r.submissionRound)
              .map((s) => (
                <li
                  key={s.id}
                  className={
                    s.stepNo === step.stepNo ? 'font-semibold text-slate-900' : 'text-slate-600'
                  }
                >
                  {s.stepNo}. {s.label}:{' '}
                  {s.status === 'APPROVED'
                    ? `approved by ${s.approver?.name}`
                    : s.status.toLowerCase().replace('_', ' ')}
                </li>
              ))}
          </ol>
        </Card>
      )}

      {data.canDecide ? (
        <Card title="Your decision">
          {actionError && (
            <Alert tone="error" className="mb-3">
              {actionError}
            </Alert>
          )}
          <Textarea
            id="approval-comment"
            label="Comment"
            hint="Required to reject or send back. Shown to the buyer."
            value={comment}
            onChange={(e) => {
              setComment(e.target.value);
              setCommentError(null);
            }}
            error={commentError}
          />
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <Button
              variant="danger"
              onClick={() => act('REJECT')}
              loading={busy === 'REJECT'}
              disabled={Boolean(busy)}
            >
              Reject
            </Button>
            <Button
              variant="secondary"
              onClick={() => act('SEND_BACK')}
              loading={busy === 'SEND_BACK'}
              disabled={Boolean(busy)}
            >
              Request changes
            </Button>
            <Button
              onClick={() => act('APPROVE')}
              loading={busy === 'APPROVE'}
              disabled={Boolean(busy)}
            >
              Approve
            </Button>
          </div>
        </Card>
      ) : (
        <Alert tone="info">
          {data.cannotDecideReason ??
            (step.status === 'OPEN'
              ? 'This step is not yours to decide.'
              : 'This step has been decided.')}{' '}
          <Link to={`/requisitions/${r.id}`} className="font-medium underline">
            Open the requisition
          </Link>
        </Alert>
      )}
    </div>
  );
}
