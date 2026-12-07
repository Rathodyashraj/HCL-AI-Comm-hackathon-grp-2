import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/client.js';
import { getOrder } from '../../api/orders.js';
import { formatINR } from '../../utils/formatINR.js';
import { formatDate, formatDateTime } from '../../utils/formatDate.js';
import Alert from '../../components/ui/Alert.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import OrderStatus from '../../components/orders/OrderStatus.jsx';
import ReceiptForm from '../../components/orders/ReceiptForm.jsx';
import Badge from '../../components/ui/Badge.jsx';
import { hasAnyRole, useAuth } from '../../context/AuthContext.jsx';

const INVOICE_STATUS = {
  MATCHED: ['green', 'Matched'],
  MATCHED_PARTIAL: ['green', 'Matched partial'],
  ON_HOLD: ['red', 'On hold'],
  RELEASED: ['gray', 'Released'],
  PENDING_MATCH: ['gray', 'Pending match'],
};

export default function OrderDetailPage() {
  const { id } = useParams();
  const [po, setPo] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const { user } = useAuth();

  useEffect(() => {
    getOrder(id)
      .then(setPo)
      .catch((err) => setError(errorMessage(err)));
  }, [id]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!po) return <Spinner label="Loading purchase order" />;

  const canReceive =
    hasAnyRole(user, ['BUYER']) && ['ISSUED', 'PARTLY_RECEIVED'].includes(po.status);

  return (
    <div className="space-y-5">
      <Link to="/orders" className="text-sm font-medium text-indigo-700 hover:underline">
        ← Purchase orders
      </Link>

      <div>
        <h1 className="flex items-center gap-3 text-xl font-semibold text-slate-900">
          {po.poNo} <OrderStatus status={po.status} />
        </h1>
        <p className="text-sm text-slate-600">
          Issued {formatDateTime(po.issuedAt)} · {po.supplier.name} · Net {po.paymentTermsDays} days
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Lines">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200 text-sm">
                <caption className="sr-only">Ordered, received and backordered quantities</caption>
                <thead className="text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="py-2 pr-3">
                      Item
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Ordered
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Received
                    </th>
                    <th scope="col" className="py-2 pr-3 text-right">
                      Backorder
                    </th>
                    <th scope="col" className="py-2 pr-3">
                      Promised
                    </th>
                    <th scope="col" className="py-2 text-right">
                      Line total
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {po.lines.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2 pr-3">
                        <p className="font-medium text-slate-900">{l.productName}</p>
                        <p className="text-xs text-slate-500">
                          {l.sku} · {formatINR(l.unitPrice)} each
                        </p>
                      </td>
                      <td className="py-2 pr-3 text-right">{l.qtyOrdered}</td>
                      <td className="py-2 pr-3 text-right">{l.qtyReceived}</td>
                      <td
                        className={`py-2 pr-3 text-right ${l.backorder > 0 ? 'font-semibold text-amber-700' : ''}`}
                      >
                        {l.backorder}
                      </td>
                      <td className="py-2 pr-3">
                        {l.revisedDate ? (
                          <>
                            <span className="text-slate-400 line-through">
                              {formatDate(l.promisedDate)}
                            </span>
                            <span className="block font-medium text-amber-700">
                              Revised {formatDate(l.revisedDate)}
                            </span>
                          </>
                        ) : (
                          formatDate(l.promisedDate)
                        )}
                      </td>
                      <td className="py-2 text-right font-medium">{formatINR(l.lineTotal)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <dl className="mt-4 space-y-1 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-600">Subtotal</dt>
                <dd>{formatINR(po.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-slate-600">GST 18%</dt>
                <dd>{formatINR(po.gst)}</dd>
              </div>
              <div className="flex justify-between text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatINR(po.total)}</dd>
              </div>
            </dl>
          </Card>

          {notice && (
            <Alert tone="success" title={notice.title}>
              {notice.text}
            </Alert>
          )}

          {canReceive && (
            <ReceiptForm
              key={po.goodsReceipts.length}
              po={po}
              onRecorded={({ goodsReceipt, purchaseOrder }) => {
                setPo(purchaseOrder);
                setNotice({
                  title: goodsReceipt.message,
                  text: `Report any damage by ${formatDateTime(goodsReceipt.damageReportBy)}.`,
                });
              }}
            />
          )}

          {po.invoices.length > 0 && (
            <Card title="Invoices">
              <ul className="divide-y divide-slate-100 text-sm">
                {po.invoices.map((inv) => {
                  const [tone, label] = INVOICE_STATUS[inv.status] ?? ['gray', inv.status];
                  return (
                    <li
                      key={inv.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <span className="font-medium text-slate-900">{inv.invoiceNo}</span>
                      <span className="text-slate-600">due {formatDate(inv.dueDate)}</span>
                      <span>{formatINR(inv.amount)}</span>
                      <Badge tone={tone}>{label}</Badge>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}

          {po.goodsReceipts.length > 0 && (
            <Card title="Goods receipts">
              <ul className="space-y-2 text-sm">
                {po.goodsReceipts.map((g) => (
                  <li key={g.id}>
                    <span className="font-medium text-slate-900">{g.grnNo}</span> ·{' '}
                    {formatDateTime(g.receivedAt)} · {g.receivedBy} ·{' '}
                    {g.lines.reduce((sum, gl) => sum + gl.qtyReceived, 0)} units
                    {g.lines.some((gl) => gl.qtyDamaged > 0) &&
                      `, ${g.lines.reduce((sum, gl) => sum + gl.qtyDamaged, 0)} damaged`}
                    {g.note && <span className="block text-slate-600">{g.note}</span>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>

        <div className="space-y-5">
          <Card title="Details">
            <dl className="space-y-2 text-sm">
              <div>
                <dt className="text-slate-500">Requisition</dt>
                <dd>
                  <Link
                    to={`/requisitions/${po.requisition.id}`}
                    className="font-medium text-indigo-700 hover:underline"
                  >
                    {po.requisition.reqNo}
                  </Link>{' '}
                  by {po.requisition.requester.name}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Cost center</dt>
                <dd>
                  {po.costCenter.code} · {po.costCenter.name}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Deliver to</dt>
                <dd>{po.deliveryLocation}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Required by</dt>
                <dd>{formatDate(po.requisition.requiredBy)}</dd>
              </div>
            </dl>
          </Card>

          <Card title="Timeline">
            <ol className="relative space-y-4 border-l border-slate-200 pl-4">
              {po.timeline.map((e, i) => (
                <li key={`${e.at}-${i}`} className="text-sm">
                  <span
                    aria-hidden="true"
                    className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-white bg-indigo-500"
                  />
                  <p className="text-slate-900">{e.label}</p>
                  {e.comment && <p className="text-xs italic text-slate-600">“{e.comment}”</p>}
                  <p className="text-xs text-slate-500">{formatDateTime(e.at)}</p>
                </li>
              ))}
            </ol>
          </Card>
        </div>
      </div>
    </div>
  );
}
