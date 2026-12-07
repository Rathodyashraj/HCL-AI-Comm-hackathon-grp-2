import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { askAssistant } from '../../api/assistant.js';
import { setCartQuantity } from '../../api/cart.js';
import { errorMessage } from '../../api/client.js';
import { formatINR } from '../../utils/formatINR.js';
import { formatDate } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';
import StockBadge from '../../components/catalog/StockBadge.jsx';

// The assistant's amounts are whole rupees; formatINR takes paise.
const rupees = (amount) => formatINR(Math.round(amount * 100));

const EXAMPLES = [
  'We are setting up 20 new seats at the Pune office: a laptop, monitor, dock and chair for each. Budget 16 lakh before GST, needed by 16 Dec.',
  'Add 20 headsets under INR 3,000 each.',
  'Order paper for the Pune office.',
];

function BudgetBar({ answer }) {
  if (answer.budget === null || answer.budget <= 0) return null;
  const used = Math.min(100, Math.round((answer.orderSubtotal / answer.budget) * 100));
  const over = answer.withinBudget === false;
  return (
    <div>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <span className="font-medium text-slate-700">
          {rupees(answer.orderSubtotal)} of {rupees(answer.budget)}
          <span className="font-normal text-slate-500">
            {' '}
            ({answer.budgetSource === 'COST_CENTER' ? 'cost center remaining' : 'your budget'},
            before GST)
          </span>
        </span>
        <span className={over ? 'font-medium text-red-700' : 'font-medium text-green-700'}>
          {over
            ? `${rupees(-answer.budgetDifference)} over budget`
            : `${rupees(answer.budgetDifference)} under budget`}
        </span>
      </div>
      <div
        className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label="Share of budget used"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={used}
      >
        <div
          className={`h-full ${over ? 'bg-red-500' : 'bg-indigo-500'}`}
          style={{ width: `${used}%` }}
        />
      </div>
    </div>
  );
}

function RecommendationCard({ rec }) {
  return (
    <li className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link
            to={`/catalog/${encodeURIComponent(rec.sku)}`}
            className="font-medium text-indigo-700 hover:underline"
          >
            {rec.productName}
          </Link>
          <p className="text-xs text-slate-500">
            {rec.sku} · {rec.category}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          <StockBadge status={rec.availability} />
          {rec.aboveLimitBy !== null && (
            <Badge tone="red">
              {rupees(rec.aboveLimitBy)} above your {rupees(rec.maxUnitPrice)} limit
            </Badge>
          )}
        </div>
      </div>
      <p className="mt-2 text-sm text-slate-700">{rec.reason}</p>
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-xs text-slate-500">Quantity</dt>
          <dd>
            {rec.quantity} {rec.unit === 'each' ? '' : rec.unit}
          </dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Unit price</dt>
          <dd>{rupees(rec.unitPrice)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Line total</dt>
          <dd className="font-medium">{rupees(rec.lineTotal)}</dd>
        </div>
        <div>
          <dt className="text-xs text-slate-500">Delivery</dt>
          <dd>
            {rec.split
              ? `${rec.split.now} now, ${rec.split.later} by ${formatDate(rec.split.laterDate)}`
              : `${rec.leadTimeDays} day${rec.leadTimeDays === 1 ? '' : 's'}`}
          </dd>
        </div>
      </dl>
    </li>
  );
}

function UnmatchedCard({ entry }) {
  const [requested, setRequested] = useState(false);
  return (
    <li className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
      <p>{entry.message}</p>
      {entry.quoteRequest && (
        <div className="mt-3">
          {requested ? (
            <p className="font-medium" role="status">
              Quote request noted. It goes to the {entry.quoteRequest.approver.toLowerCase()} for
              approval (demo: not sent to a supplier).
            </p>
          ) : (
            <Button variant="secondary" onClick={() => setRequested(true)}>
              Request a quote
            </Button>
          )}
        </div>
      )}
    </li>
  );
}

function FallbackPanel({ answer }) {
  return (
    <div className="space-y-3">
      <Alert tone="warning" title="Showing plain catalogue results">
        {answer.warnings[0]}
      </Alert>
      <p className="text-sm text-slate-700">{answer.interpretedRequirement}</p>
      {answer.catalogResults.length > 0 && (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {answer.catalogResults.map((r) => (
            <li key={r.sku} className="flex flex-wrap items-center justify-between gap-2 p-3">
              <div>
                <Link
                  to={`/catalog/${encodeURIComponent(r.sku)}`}
                  className="font-medium text-indigo-700 hover:underline"
                >
                  {r.productName}
                </Link>
                <p className="text-xs text-slate-500">
                  {r.sku} · {r.category}
                </p>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <StockBadge status={r.availability} />
                <span>
                  {rupees(r.unitPrice)} each{r.quantity > 1 ? ` at ${r.quantity}` : ''}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link to="/catalog" className="text-sm font-medium text-indigo-700 hover:underline">
        Open the catalogue
      </Link>
    </div>
  );
}

function AnswerView({ answer }) {
  const navigate = useNavigate();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState(null);

  async function addAll() {
    setAdding(true);
    setError(null);
    try {
      // The cart re-prices every line on the server; only SKU and quantity are sent.
      for (const rec of answer.recommendations) await setCartQuantity(rec.sku, rec.quantity);
      navigate('/requisitions/new');
    } catch (err) {
      setError(errorMessage(err));
      setAdding(false);
    }
  }

  if (answer.fallback) return <FallbackPanel answer={answer} />;
  if (answer.clarifyingQuestion) {
    return <p className="font-medium text-slate-900">{answer.clarifyingQuestion}</p>;
  }

  return (
    <div className="space-y-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          What I understood
        </p>
        <p className="text-sm text-slate-800">{answer.interpretedRequirement}</p>
      </div>

      {answer.recommendations.length > 0 && (
        <>
          <ul className="space-y-3">
            {answer.recommendations.map((rec) => (
              <RecommendationCard key={rec.sku} rec={rec} />
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3">
            <p className="text-sm">
              Subtotal before GST:{' '}
              <span className="font-semibold">{rupees(answer.orderSubtotal)}</span>
            </p>
            <Button onClick={addAll} loading={adding}>
              Add all to requisition
            </Button>
          </div>
          <BudgetBar answer={answer} />
        </>
      )}

      {answer.unmatched.length > 0 && (
        <ul className="space-y-3">
          {answer.unmatched.map((entry, i) => (
            <UnmatchedCard key={`${entry.need}-${i}`} entry={entry} />
          ))}
        </ul>
      )}

      {answer.warnings.length > 0 && (
        <Alert tone="warning" title="Please check">
          <ul className="list-disc space-y-1 pl-5">
            {answer.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}

export default function BuyingAssistantPage() {
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState([]); // [{ message, answer }]
  const [sessionId, setSessionId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [turns, loading]);

  async function send(text) {
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setError('Please describe what you need in a few words.');
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const answer = await askAssistant(trimmed, sessionId);
      setSessionId(answer.sessionId);
      setTurns((t) => [...t, { message: trimmed, answer }]);
      setMessage('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey && !loading) {
      e.preventDefault();
      send(message);
    }
  }

  function newChat() {
    setTurns([]);
    setSessionId(null);
    setError(null);
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Buying assistant</h1>
          <p className="text-sm text-slate-600">
            Describe what you need. Recommendations come only from your contract catalogue, and
            every price and total is worked out by ProcureHub, not by the AI.
          </p>
        </div>
        {turns.length > 0 && (
          <Button variant="secondary" onClick={newChat} disabled={loading}>
            New chat
          </Button>
        )}
      </div>

      {turns.length === 0 && (
        <Card title="Try one of these">
          <ul className="space-y-2">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  onClick={() => setMessage(ex)}
                  className="w-full rounded-md border border-slate-200 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                >
                  {ex}
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <ol className="space-y-4" aria-live="polite">
        {turns.map((turn, i) => (
          <li key={i} className="space-y-3">
            <div className="ml-auto max-w-[85%] rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
              {turn.message}
            </div>
            <Card>
              <AnswerView answer={turn.answer} />
            </Card>
          </li>
        ))}
      </ol>

      {loading && <Spinner label="Finding contract items" />}
      {error && <Alert tone="error">{error}</Alert>}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(message);
        }}
        className="space-y-2"
      >
        <Textarea
          id="assistant-message"
          label={turns.length ? 'Reply or add to your request' : 'What do you need?'}
          hint="Press Enter to send, Shift+Enter for a new line."
          value={message}
          maxLength={1000}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={onKeyDown}
          disabled={loading}
        />
        <div className="flex justify-end">
          <Button type="submit" loading={loading}>
            Ask
          </Button>
        </div>
      </form>
      <div ref={endRef} />
    </div>
  );
}
