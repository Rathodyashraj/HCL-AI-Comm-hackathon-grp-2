import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { getItem, getPrice } from '../../api/catalog.js';
import { addToCart } from '../../api/cart.js';
import { errorMessage } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatINR } from '../../utils/formatINR.js';
import Alert from '../../components/ui/Alert.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import QuantityInput, { parseQuantity } from '../../components/ui/QuantityInput.jsx';
import StockBadge from '../../components/catalog/StockBadge.jsx';
import TierPrices from '../../components/catalog/TierPrices.jsx';

/** "maxLoad" -> "Max load" */
const specLabel = (key) =>
  key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (c) => c.toUpperCase())
    .replace(/ ([A-Z])/g, (m) => m.toLowerCase());

export default function ProductPage() {
  const { sku } = useParams();
  const { user } = useAuth();
  const canBuy = user.organization.status === 'ACTIVE';

  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [qty, setQty] = useState('1');
  const quantity = parseQuantity(qty);
  const debouncedQty = useDebouncedValue(quantity, 250);
  const [quote, setQuote] = useState(null);
  const [quoteError, setQuoteError] = useState(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    setData(null);
    setError(null);
    getItem(sku)
      .then(setData)
      .catch((err) => setError(errorMessage(err)));
  }, [sku]);

  // The price for the chosen quantity always comes from the server.
  useEffect(() => {
    if (!debouncedQty || !data) return undefined;
    const controller = new AbortController();
    setQuoteError(null);
    getPrice(sku, debouncedQty, { signal: controller.signal })
      .then(setQuote)
      .catch((err) => {
        if (!controller.signal.aborted) setQuoteError(errorMessage(err));
      });
    return () => controller.abort();
  }, [sku, debouncedQty, data]);

  async function add() {
    if (!quantity) return;
    setAdding(true);
    setNotice(null);
    try {
      await addToCart(sku, quantity);
      setNotice({ tone: 'success', text: `Added ${quantity} to your cart.` });
    } catch (err) {
      setNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setAdding(false);
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Alert tone="error">{error}</Alert>
        <Link to="/catalog" className="text-sm font-medium text-indigo-700 hover:underline">
          ← Back to catalogue
        </Link>
      </div>
    );
  }
  if (!data) return <Spinner label="Loading item" />;

  const { item } = data;
  const current = quote && quote.quantity === quantity ? quote : null;

  return (
    <div className="space-y-5">
      <Link to="/catalog" className="text-sm font-medium text-indigo-700 hover:underline">
        ← Back to catalogue
      </Link>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {item.category} · {item.sku}
            </p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">{item.name}</h1>
            <p className="mt-2 text-sm text-slate-600">{item.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-3 text-sm text-slate-600">
              <StockBadge status={item.stockStatus} stock={item.stock} />
              <span>{item.stock} in stock</span>
              <span>· Lead time {item.leadTimeDays} days</span>
              {item.supplier && <span>· Supplied by {item.supplier}</span>}
            </div>
          </Card>

          <Card title="Specifications">
            <table className="min-w-full text-sm">
              <caption className="sr-only">Specifications of {item.name}</caption>
              <tbody className="divide-y divide-slate-100">
                {Object.entries(item.specifications ?? {}).map(([key, value]) => (
                  <tr key={key}>
                    <th
                      scope="row"
                      className="w-1/3 py-2 pr-4 text-left font-medium text-slate-600"
                    >
                      {specLabel(key)}
                    </th>
                    <td className="py-2 text-slate-900">{String(value)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-4 text-sm text-slate-500">
              {item.datasheet ? (
                <>
                  A datasheet is published for this item.{' '}
                  <Link
                    to={`/ask?q=${encodeURIComponent(`What does the ${item.name} datasheet say about its warranty?`)}`}
                    className="font-medium text-indigo-700 hover:underline"
                  >
                    Ask ProcureHub about it
                  </Link>
                </>
              ) : (
                'No datasheet has been published for this item yet.'
              )}
            </p>
          </Card>
        </div>

        <Card title="Price" className="h-fit">
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-slate-600">List price</dt>
              <dd className={item.onContract ? 'text-slate-400 line-through' : 'text-slate-900'}>
                {formatINR(item.listPrice)}
              </dd>
            </div>
          </dl>
          <div className="mt-4">
            <p className="mb-2 text-sm font-medium text-slate-700">
              {item.onContract ? 'Your contract price by quantity' : 'Not on your contract'}
            </p>
            <TierPrices tiers={item.tiers} appliedMinQty={current?.appliedMinQty ?? null} />
            {!item.onContract && data.pricing === 'CONTRACT' && (
              <p className="mt-2 text-xs text-amber-700">
                Off-contract items are bought at list price and need Procurement manager approval.
              </p>
            )}
          </div>

          <div className="mt-5 flex items-end gap-3">
            <div>
              <label htmlFor="product-qty" className="block text-sm font-medium text-slate-700">
                Quantity
              </label>
              <QuantityInput id="product-qty" value={qty} onChange={setQty} disabled={!canBuy} />
            </div>
            <Button onClick={add} loading={adding} disabled={!canBuy || !quantity}>
              Add to cart
            </Button>
          </div>

          <div className="mt-4 rounded-md bg-slate-50 p-3 text-sm" aria-live="polite">
            {quoteError && <p className="text-red-600">{quoteError}</p>}
            {!quoteError && current && (
              <>
                <p className="flex justify-between">
                  <span className="text-slate-600">Unit price</span>
                  <span className="font-medium">{formatINR(current.unitPrice)}</span>
                </p>
                <p className="flex justify-between">
                  <span className="text-slate-600">Line total (excl. GST)</span>
                  <span className="font-semibold">{formatINR(current.lineTotal)}</span>
                </p>
                {current.shortBy > 0 && (
                  <p className="mt-2 text-amber-700">
                    Only {current.availableNow} in stock: {current.availableNow} ship now,{' '}
                    {current.shortBy} in about {item.leadTimeDays} days.
                  </p>
                )}
              </>
            )}
            {!quoteError && !current && quantity && <Spinner size="sm" label="Pricing" />}
            {!quantity && <p className="text-slate-500">Enter a quantity from 1 to 10,000.</p>}
          </div>

          {notice && (
            <Alert tone={notice.tone} className="mt-4">
              {notice.text}{' '}
              {notice.tone === 'success' && (
                <Link to="/cart" className="font-medium underline">
                  View cart
                </Link>
              )}
            </Alert>
          )}
          {!canBuy && (
            <p className="mt-4 text-xs text-slate-500">
              Ordering is available once your company is verified.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
