import { useCallback, useEffect, useState } from 'react';
import { errorMessage, fieldErrors } from '../../api/client.js';
import { listDocuments, reindexDocument, uploadDocument } from '../../api/knowledge.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Input from '../../components/ui/Input.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import Pagination from '../../components/ui/Pagination.jsx';

const LIFECYCLE = {
  IN_FORCE: ['green', 'In force'],
  EXPIRED: ['gray', 'Expired'],
  SUPERSEDED: ['gray', 'Superseded'],
  SCHEDULED: ['indigo', 'Not yet effective'],
};
const INDEX = {
  INDEXED: ['green', 'Indexed'],
  PENDING: ['amber', 'Pending'],
  FAILED: ['red', 'Index failed'],
};
const AUDIENCES = [
  ['BUYER', 'Buyers'],
  ['APPROVER', 'Approvers'],
  ['FINANCE', 'Finance'],
];

export default function DocumentsPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [page, setPage] = useState(1);

  const load = useCallback(() => {
    setError(null);
    return listDocuments({ page, size: 50 })
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [page]);

  useEffect(() => {
    load();
  }, [load]);

  async function reindex(doc) {
    setBusyId(doc.id);
    setNotice(null);
    try {
      const updated = await reindexDocument(doc.id);
      setNotice(
        updated.indexStatus === 'INDEXED'
          ? { tone: 'success', text: `${doc.title} re-indexed: ${updated.chunkCount} chunks.` }
          : { tone: 'error', text: `${doc.title} could not be indexed: ${updated.indexError}` },
      );
      await load();
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Documents</h1>
        <p className="text-sm text-slate-600">
          Approved documents that Ask ProcureHub answers from. Shared documents apply to every
          company and are maintained by ProcureHub.
        </p>
      </div>

      {notice && <Alert tone={notice.tone}>{notice.text}</Alert>}
      {error && <Alert tone="error">{error}</Alert>}
      {!data && !error && <Spinner label="Loading documents" />}

      {data && (
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">Knowledge documents and their index status</caption>
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3">
                  Document
                </th>
                <th scope="col" className="px-4 py-3">
                  Version
                </th>
                <th scope="col" className="px-4 py-3">
                  In force
                </th>
                <th scope="col" className="px-4 py-3">
                  For
                </th>
                <th scope="col" className="px-4 py-3">
                  Index
                </th>
                <th scope="col" className="px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.items.map((d) => {
                const [lTone, lLabel] = LIFECYCLE[d.lifecycle] ?? ['gray', d.lifecycle];
                const [iTone, iLabel] = INDEX[d.indexStatus] ?? ['gray', d.indexStatus];
                return (
                  <tr key={d.id} className="align-top">
                    <td className="px-4 py-3">
                      <p className="font-medium text-slate-900">{d.title}</p>
                      <p className="text-xs text-slate-500">
                        {d.docType} · {d.sourceFile} ·{' '}
                        {d.scope === 'SHARED' ? 'Shared' : 'Your company'}
                      </p>
                    </td>
                    <td className="px-4 py-3">{d.version}</td>
                    <td className="px-4 py-3">
                      <Badge tone={lTone}>{lLabel}</Badge>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDate(d.effectiveDate)}
                        {d.expiryDate ? ` to ${formatDate(d.expiryDate)}` : ' onwards'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {d.audience.map((a) => AUDIENCES.find(([v]) => v === a)?.[1] ?? a).join(', ')}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={iTone}>{iLabel}</Badge>
                      <p className="mt-1 text-xs text-slate-500">
                        {d.chunkCount} chunks
                        {d.indexedAt && ` · ${formatDateTime(d.indexedAt)}`}
                      </p>
                      {d.indexError && <p className="mt-1 text-xs text-red-700">{d.indexError}</p>}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {d.canReindex && (
                        <Button
                          variant="secondary"
                          onClick={() => reindex(d)}
                          loading={busyId === d.id}
                          disabled={Boolean(busyId)}
                          aria-label={`Re-index ${d.title} version ${d.version}`}
                        >
                          Re-index
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {data && (
        <Pagination
          page={data.page}
          totalPages={data.totalPages}
          total={data.total}
          label="documents"
          onPage={setPage}
        />
      )}

      <UploadForm
        onUploaded={async (doc) => {
          setNotice(
            doc.indexStatus === 'INDEXED'
              ? {
                  tone: 'success',
                  text: `${doc.title} uploaded and indexed: ${doc.chunkCount} chunks.`,
                }
              : {
                  tone: 'error',
                  text: `${doc.title} was saved but could not be indexed: ${doc.indexError}`,
                },
          );
          await load();
        }}
      />
    </div>
  );
}

const EMPTY = { title: '', doc_type: '', version: '', effective_date: '', expiry_date: '' };

function UploadForm({ onUploaded }) {
  const [file, setFile] = useState(null);
  const [fields, setFields] = useState(EMPTY);
  const [audience, setAudience] = useState(['BUYER', 'APPROVER', 'FINANCE']);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const isPdf = file?.name.toLowerCase().endsWith('.pdf');

  const set = (key) => (e) => setFields({ ...fields, [key]: e.target.value });
  const toggle = (a) =>
    setAudience(audience.includes(a) ? audience.filter((x) => x !== a) : [...audience, a]);

  async function submit(e) {
    e.preventDefault();
    const problems = {};
    if (!file) problems.file = 'Choose a Markdown (.md) or PDF file.';
    if (audience.length === 0) problems.audience = 'Choose at least one audience.';
    // A PDF has no front matter, so its metadata must come from the form.
    if (isPdf) {
      if (!fields.title.trim()) problems.title = 'Enter the title.';
      if (!fields.doc_type.trim()) problems.doc_type = 'Enter the document type.';
      if (!fields.version.trim()) problems.version = 'Enter the version.';
      if (!fields.effective_date) problems.effective_date = 'Choose the effective date.';
    }
    setErrors(problems);
    setError(null);
    if (Object.keys(problems).length) return;

    setSaving(true);
    try {
      const doc = await uploadDocument(file, { ...fields, audience });
      setFile(null);
      setFields(EMPTY);
      setFormKey((k) => k + 1);
      await onUploaded(doc);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card title="Upload a document">
      <form key={formKey} onSubmit={submit} noValidate className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}
        <div>
          <label htmlFor="doc-file" className="block text-sm font-medium text-slate-700">
            File{' '}
            <span className="text-red-600" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id="doc-file"
            type="file"
            accept=".md,.markdown,.pdf"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            aria-invalid={errors.file ? true : undefined}
            aria-describedby="doc-file-hint"
            className="mt-1 block w-full text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-indigo-700 hover:file:bg-indigo-100"
          />
          <p id="doc-file-hint" className="mt-1 text-xs text-slate-500">
            Markdown (with optional front matter) or PDF, up to 5 MB. In a PDF each page is one
            section, headed by its first line. Fields below override the front matter.
          </p>
          {errors.file && <p className="mt-1 text-xs font-medium text-red-600">{errors.file}</p>}
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Input
            id="doc-title"
            label="Title"
            value={fields.title}
            onChange={set('title')}
            error={errors.title}
            required={isPdf}
            className="lg:col-span-2"
          />
          <Input
            id="doc-type"
            label="Type"
            placeholder="POLICY, GUIDE…"
            value={fields.doc_type}
            onChange={set('doc_type')}
            error={errors.doc_type}
            required={isPdf}
          />
          <Input
            id="doc-version"
            label="Version"
            placeholder="2026.1"
            value={fields.version}
            onChange={set('version')}
            error={errors.version}
            required={isPdf}
          />
          <Input
            id="doc-effective"
            label="Effective from"
            type="date"
            value={fields.effective_date}
            onChange={set('effective_date')}
            error={errors.effective_date}
            required={isPdf}
          />
          <Input
            id="doc-expiry"
            label="Expires (optional)"
            type="date"
            value={fields.expiry_date}
            onChange={set('expiry_date')}
            error={errors.expiry_date}
          />
        </div>
        <fieldset>
          <legend className="text-sm font-medium text-slate-700">Written for</legend>
          <div className="mt-2 flex flex-wrap gap-4">
            {AUDIENCES.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={audience.includes(value)}
                  onChange={() => toggle(value)}
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-300"
                />
                {label}
              </label>
            ))}
          </div>
          {errors.audience && (
            <p className="mt-1 text-xs font-medium text-red-600">{errors.audience}</p>
          )}
        </fieldset>
        <div className="flex justify-end">
          <Button type="submit" loading={saving}>
            Upload and index
          </Button>
        </div>
      </form>
    </Card>
  );
}
