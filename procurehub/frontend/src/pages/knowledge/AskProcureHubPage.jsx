import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { errorMessage, fieldErrors } from '../../api/client.js';
import { askKnowledge, escalateQuestion } from '../../api/knowledge.js';
import { formatDate } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Textarea from '../../components/ui/Textarea.jsx';

const EXAMPLES = [
  'Who needs to approve an order of INR 15 lakh?',
  'and above 25 lakh?',
  'What are our payment terms?',
  'Do you accept a letter of credit?',
  'What warranty does the VL-14 laptop have?',
];

const CONFIDENCE = {
  HIGH: ['green', 'High confidence'],
  MEDIUM: ['amber', 'Medium confidence'],
  LOW: ['red', 'Low confidence'],
};
const AUDIENCE_LABELS = {
  BUYER: 'Buyers',
  APPROVER: 'Approvers',
  FINANCE: 'Finance',
  STAFF: 'Staff',
};

export default function AskProcureHubPage() {
  const [params] = useSearchParams();
  const [question, setQuestion] = useState(params.get('q') ?? '');
  const [questionError, setQuestionError] = useState(null);
  const [turns, setTurns] = useState([]); // [{ question, answer }]
  const [sessionId, setSessionId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null); // index of the answer shown in the side panel
  const bottom = useRef(null);

  useEffect(() => {
    bottom.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [turns.length, loading]);

  async function send(text) {
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setQuestionError('Type a question (at least 3 characters).');
      return;
    }
    setQuestionError(null);
    setError(null);
    setLoading(true);
    try {
      const answer = await askKnowledge(trimmed, sessionId);
      setSessionId(answer.sessionId);
      setTurns((t) => {
        setSelected(t.length);
        return [...t, { question: trimmed, answer }];
      });
      setQuestion('');
    } catch (err) {
      setQuestionError(fieldErrors(err).question ?? null);
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  function newConversation() {
    setTurns([]);
    setSessionId(null);
    setSelected(null);
    setError(null);
  }

  const shown = selected !== null ? turns[selected]?.answer : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Ask ProcureHub</h1>
          <p className="text-sm text-slate-600">
            Answers come only from your company&apos;s approved documents, with their sources.
          </p>
        </div>
        {turns.length > 0 && (
          <Button variant="secondary" onClick={newConversation}>
            New conversation
          </Button>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-3">
          {turns.length === 0 && (
            <Card title="Try asking">
              <ul className="flex flex-wrap gap-2">
                {EXAMPLES.map((e) => (
                  <li key={e}>
                    <button
                      type="button"
                      onClick={() => setQuestion(e)}
                      className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-left text-sm text-slate-700 hover:border-indigo-300 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                    >
                      {e}
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <ol className="space-y-4" aria-live="polite">
            {turns.map((t, i) => (
              <li key={`${t.answer.sessionId}-${i}`} className="space-y-2">
                <p className="ml-auto w-fit max-w-[85%] rounded-lg bg-indigo-600 px-4 py-2 text-sm text-white">
                  {t.question}
                </p>
                <AnswerCard
                  answer={t.answer}
                  active={selected === i}
                  onShowEvidence={() => setSelected(i)}
                />
              </li>
            ))}
          </ol>
          {loading && <Spinner label="Searching the approved documents" />}
          {error && <Alert tone="error">{error}</Alert>}
          <div ref={bottom} />

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(question);
            }}
            className="rounded-lg border border-slate-200 bg-white p-4"
          >
            <Textarea
              id="knowledge-question"
              label={turns.length ? 'Ask a follow-up or a new question' : 'Your question'}
              rows={2}
              value={question}
              onChange={(e) => {
                setQuestion(e.target.value);
                setQuestionError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  send(question);
                }
              }}
              hint="Press Enter to send, Shift + Enter for a new line."
              error={questionError}
              maxLength={500}
            />
            <div className="mt-3 flex justify-end">
              <Button type="submit" loading={loading}>
                Ask
              </Button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-2">
          <EvidencePanel answer={shown} />
        </div>
      </div>
    </div>
  );
}

function AnswerCard({ answer, active, onShowEvidence }) {
  const [tone, label] = CONFIDENCE[answer.confidence] ?? ['gray', answer.confidence];
  const [escalation, setEscalation] = useState(null);
  const [sending, setSending] = useState(false);
  const [escalateError, setEscalateError] = useState(null);

  async function escalate() {
    setSending(true);
    setEscalateError(null);
    try {
      setEscalation(await escalateQuestion(answer.standaloneQuestion, answer.sessionId));
    } catch (err) {
      setEscalateError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className={`rounded-lg border bg-white p-4 shadow-sm ${active ? 'border-indigo-300' : 'border-slate-200'}`}
    >
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {answer.notFound ? (
          <Badge tone="gray">Not found</Badge>
        ) : (
          <Badge tone={tone}>{label}</Badge>
        )}
        {answer.followUpRequired && <Badge tone="amber">Follow-up needed</Badge>}
        {answer.fallback && <Badge tone="gray">AI fallback</Badge>}
        {answer.isFollowUp && (
          <span className="text-xs text-slate-500">Understood as: {answer.standaloneQuestion}</span>
        )}
      </div>
      <p className="whitespace-pre-line text-sm text-slate-900">{answer.answer}</p>

      {answer.sources.length > 0 && (
        <div className="mt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Sources</p>
          <ol className="mt-1 flex flex-wrap gap-2">
            {answer.sources.map((s, i) => (
              <li key={`${s.document}-${s.section}-${s.version}`}>
                <button
                  type="button"
                  onClick={onShowEvidence}
                  className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-left text-xs text-slate-700 hover:border-indigo-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
                >
                  <span className="font-semibold">[{i + 1}]</span> {s.document} · {s.section} · v
                  {s.version}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}

      {answer.followUpRequired && (
        <div className="mt-3 border-t border-slate-100 pt-3">
          {escalation ? (
            <Alert tone="success">{escalation.message}</Alert>
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" onClick={escalate} loading={sending}>
                Send to account manager
              </Button>
              <span className="text-xs text-slate-500">
                A person will answer if the documents are not enough.
              </span>
            </div>
          )}
          {escalateError && (
            <Alert tone="error" className="mt-2">
              {escalateError}
            </Alert>
          )}
        </div>
      )}
      <button
        type="button"
        onClick={onShowEvidence}
        className="mt-3 text-xs font-medium text-indigo-700 hover:underline lg:hidden"
      >
        Show the documents searched
      </button>
    </div>
  );
}

function EvidencePanel({ answer }) {
  if (!answer) {
    return (
      <Card title="What was searched">
        <p className="text-sm text-slate-600">
          After you ask, this panel shows the document excerpts that were found, their scores and
          which ones the answer used.
        </p>
      </Card>
    );
  }
  const f = answer.filters;
  return (
    <Card title="What was searched" className="lg:sticky lg:top-4">
      <dl className="grid grid-cols-2 gap-2 text-xs text-slate-600">
        <div>
          <dt className="font-medium text-slate-500">Documents in force on</dt>
          <dd className="text-slate-900">{formatDate(f.asOf)}</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Company</dt>
          <dd className="text-slate-900">{f.company} + shared</dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Written for</dt>
          <dd className="text-slate-900">
            {f.audiences.map((a) => AUDIENCE_LABELS[a]).join(', ')}
          </dd>
        </div>
        <div>
          <dt className="font-medium text-slate-500">Status</dt>
          <dd className="text-slate-900">Approved only</dd>
        </div>
      </dl>
      {answer.retrieved.length === 0 ? (
        <p className="mt-4 text-sm text-slate-600">No excerpts were found.</p>
      ) : (
        <ol className="mt-4 space-y-3">
          {answer.retrieved.map((r) => (
            <li
              key={r.excerpt}
              className={`rounded-md border p-3 text-xs ${r.cited ? 'border-indigo-300 bg-indigo-50/60' : 'border-slate-200'}`}
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900">
                  {r.excerpt}. {r.document}
                </p>
                <span className="whitespace-nowrap text-slate-500" title="Similarity, 0 to 1">
                  score {r.score.toFixed(2)}
                </span>
              </div>
              <p className="text-slate-600">
                {r.section} · v{r.version}
                {r.cited && (
                  <span className="ml-2 font-medium text-indigo-700">used in the answer</span>
                )}
              </p>
              <p className="mt-1 line-clamp-4 whitespace-pre-line text-slate-700">{r.text}</p>
            </li>
          ))}
        </ol>
      )}
      {answer.notFound && answer.retrieved.length > 0 && (
        <p className="mt-3 text-xs text-slate-500">
          None of these was close enough to answer the question, so the assistant did not guess.
        </p>
      )}
    </Card>
  );
}
