import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { clearCart, getCart, removeFromCart, setCartQuantity } from '../../api/cart.js';
import { errorMessage } from '../../api/client.js';
import { formatINR } from '../../utils/formatINR.js';
import Alert from '../../components/ui/Alert.jsx';
import Badge from '../../components/ui/Badge.jsx';
import Button from '../../components/ui/Button.jsx';
import Card from '../../components/ui/Card.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import QuantityInput, { parseQuantity } from '../../components/ui/QuantityInput.jsx';
import StockBadge from '../../components/catalog/StockBadge.jsx';
import { tierLabel } from '../../components/catalog/TierPrices.jsx';

export default function CartPage() {
  const [cart, setCart] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getCart()
      .then(setCart)
      .catch((err) => setError(errorMessage(err)));
  }, []);

  /** Runs a cart change; the server returns the re-priced cart. */
  async function run(action) {
    setBusy(true);
    setError(null);
    try {
      setCart(await action());
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!cart && !error) return <Spinner label="Loading your cart" />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Cart</h1>
          <p className="text-sm text-slate-600">
            Prices are worked out again on the server every time the cart changes.
          </p>
        </div>
        {cart?.lines.length > 0 && (
          <Button variant="secondary" disabled={busy} onClick={() => run(clearCart)}>
            Empty cart
          </Button>
        )}
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      {cart && cart.lines.length === 0 && (
        <Card className="text-center">
          <p className="text-slate-600">Your cart is empty.</p>
          <Link
            to="/catalog"
            className="mt-4 inline-flex rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
          >
            Browse the catalogue
          </Link>
        </Card>
      )}

      {cart && cart.lines.length > 0 && (
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white lg:col-span-2">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <caption className="sr-only">Items in your cart</caption>
              <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">
                    Item
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Unit price
                  </th>
                  <th scope="col" className="px-4 py-3">
                    Quantity
                  </th>
                  <th scope="col" className="px-4 py-3 text-right">
                    Line total
                  </th>
                  <th scope="col" className="px-4 py-3">
                    <span className="sr-only">Remove</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cart.lines.map((line) => (
                  <CartRow
                    key={line.sku}
                    line={line}
                    busy={busy}
                    onQuantity={(q) => run(() => setCartQuantity(line.sku, q))}
                    onRemove={() => run(() => removeFromCart(line.sku))}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <Card title="Order summary" className="h-fit">
            <dl className="space-y-2 text-sm">
              <SummaryRow label={`Subtotal (${cart.unitCount} units)`} value={cart.subtotal} />
              <SummaryRow label={`GST ${cart.gstRatePercent}%`} value={cart.gst} />
              <div className="border-t border-slate-200 pt-2">
                <SummaryRow label="Total" value={cart.total} strong />
              </div>
              {cart.savings > 0 && (
                <p className="text-green-700">
                  You save {formatINR(cart.savings)} against list prices.
                </p>
              )}
            </dl>
            {cart.hasOffContract && (
              <Alert tone="warning" className="mt-4">
                Some items are not on your contract. They are priced at list price and need
                Procurement manager approval.
              </Alert>
            )}
            <Link
              to="/requisitions/new"
              aria-disabled={busy}
              className="mt-5 inline-flex w-full items-center justify-center rounded-md bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300"
            >
              Create requisition
            </Link>
            <p className="mt-2 text-xs text-slate-500">
              You will see the budget check and approval route before you submit.
            </p>
          </Card>
        </div>
      )}
    </div>
  );
}

function SummaryRow({ label, value, strong = false }) {
  return (
    <div className={`flex justify-between ${strong ? 'text-base font-semibold' : ''}`}>
      <dt className={strong ? 'text-slate-900' : 'text-slate-600'}>{label}</dt>
      <dd className="text-slate-900">{formatINR(value)}</dd>
    </div>
  );
}

function CartRow({ line, busy, onQuantity, onRemove }) {
  const [qty, setQty] = useState(String(line.quantity));
  useEffect(() => setQty(String(line.quantity)), [line.quantity]);
  const applied = line.tiers.find((t) => t.applied);

  function commit() {
    const q = parseQuantity(qty);
    if (q && q !== line.quantity) onQuantity(q);
    if (!q) setQty(String(line.quantity));
  }

  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <Link
          to={`/catalog/${encodeURIComponent(line.sku)}`}
          className="font-medium text-slate-900 hover:text-indigo-700 hover:underline"
        >
          {line.name}
        </Link>
        <p className="text-xs text-slate-500">{line.sku}</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          <StockBadge status={line.stockStatus} stock={line.stock} />
          {line.onContract ? (
            <Badge tone="indigo">Tier {tierLabel(applied)}</Badge>
          ) : (
            <Badge tone="amber">Off-contract</Badge>
          )}
        </div>
        {line.shortBy > 0 && (
          <p className="mt-1 text-xs text-amber-700">
            Only {line.availableNow} in stock: {line.availableNow} ship now, {line.shortBy} in about{' '}
            {line.leadTimeDays} days.
          </p>
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <span className="block">{formatINR(line.unitPrice)}</span>
        {line.onContract && line.listUnitPrice > line.unitPrice && (
          <span className="block text-xs text-slate-400 line-through">
            {formatINR(line.listUnitPrice)}
          </span>
        )}
      </td>
      <td className="px-4 py-3">
        <QuantityInput
          id={`cart-qty-${line.sku}`}
          label={`Quantity of ${line.name}`}
          value={qty}
          onChange={setQty}
          onCommit={commit}
          disabled={busy}
        />
      </td>
      <td className="px-4 py-3 text-right font-medium">{formatINR(line.lineTotal)}</td>
      <td className="px-4 py-3 text-right">
        <Button variant="ghost" onClick={onRemove} disabled={busy}>
          Remove<span className="sr-only"> {line.name}</span>
        </Button>
      </td>
    </tr>
  );
}
