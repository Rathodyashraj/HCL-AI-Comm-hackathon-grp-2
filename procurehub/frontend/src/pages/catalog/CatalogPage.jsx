import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { getCategories, searchItems } from '../../api/catalog.js';
import { addToCart } from '../../api/cart.js';
import { errorMessage } from '../../api/client.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useDebouncedValue } from '../../hooks/useDebouncedValue.js';
import { formatINR } from '../../utils/formatINR.js';
import Alert from '../../components/ui/Alert.jsx';
import Button from '../../components/ui/Button.jsx';
import Spinner from '../../components/ui/Spinner.jsx';
import QuantityInput, { parseQuantity } from '../../components/ui/QuantityInput.jsx';
import StockBadge from '../../components/catalog/StockBadge.jsx';
import TierPrices, { appliedTierMin } from '../../components/catalog/TierPrices.jsx';

const PAGE_SIZE = 20;
const SHIPS_WITHIN = [
  { value: '', label: 'Any delivery time' },
  { value: '2', label: 'Ships within 2 days' },
  { value: '3', label: 'Ships within 3 days' },
  { value: '7', label: 'Ships within a week' },
];

export default function CatalogPage() {
  const { user } = useAuth();
  const canBuy = user.organization.status === 'ACTIVE';
  const [params, setParams] = useSearchParams();
  const filters = {
    query: params.get('query') ?? '',
    category: params.get('category') ?? '',
    contractOnly: params.get('contractOnly') === 'true',
    shipsWithinDays: params.get('shipsWithinDays') ?? '',
    page: Number(params.get('page')) || 1,
  };

  const [searchText, setSearchText] = useState(filters.query);
  const debouncedSearch = useDebouncedValue(searchText.trim(), 300);
  const [categories, setCategories] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  /** Updates one or more URL filters; any filter change goes back to page 1. */
  function setFilters(changes) {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === '' || value === false || value === null) next.delete(key);
      else next.set(key, String(value));
    }
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  }

  // Typing in the search box updates the URL after a short pause.
  useEffect(() => {
    if (debouncedSearch !== filters.query) setFilters({ query: debouncedSearch });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch]);

  useEffect(() => {
    getCategories()
      .then(setCategories)
      .catch(() => setCategories([]));
  }, []);

  const queryKey = params.toString();
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    searchItems(
      {
        query: filters.query,
        category: filters.category,
        contractOnly: filters.contractOnly || undefined,
        shipsWithinDays: filters.shipsWithinDays,
        page: filters.page,
        size: PAGE_SIZE,
      },
      { signal: controller.signal },
    )
      .then((data) => {
        setResult(data);
        setLoading(false);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(errorMessage(err));
        setLoading(false);
      });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const anyFilter =
    filters.query || filters.category || filters.contractOnly || filters.shipsWithinDays;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Catalogue</h1>
          <p className="text-sm text-slate-600">
            {result?.pricing === 'LIST'
              ? 'Showing list prices. Contract prices appear once your company is verified.'
              : 'Prices shown are your company contract prices, excluding GST.'}
          </p>
        </div>
        {canBuy && (
          <Link to="/cart" className="text-sm font-medium text-indigo-700 hover:underline">
            Go to cart →
          </Link>
        )}
      </div>

      <form
        role="search"
        onSubmit={(e) => e.preventDefault()}
        className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="sm:col-span-2 lg:col-span-1">
          <label htmlFor="catalog-search" className="block text-sm font-medium text-slate-700">
            Search
          </label>
          <input
            id="catalog-search"
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Laptop, chair, VL-14…"
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>
        <div>
          <label htmlFor="catalog-category" className="block text-sm font-medium text-slate-700">
            Category
          </label>
          <select
            id="catalog-category"
            value={filters.category}
            onChange={(e) => setFilters({ category: e.target.value })}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name} ({c.itemCount})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="catalog-ships" className="block text-sm font-medium text-slate-700">
            Delivery
          </label>
          <select
            id="catalog-ships"
            value={filters.shipsWithinDays}
            onChange={(e) => setFilters({ shipsWithinDays: e.target.value })}
            className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          >
            {SHIPS_WITHIN.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={filters.contractOnly}
            onChange={(e) => setFilters({ contractOnly: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-300"
          />
          Contract items only
        </label>
      </form>

      {notice && (
        <Alert tone={notice.tone}>
          {notice.text}{' '}
          {notice.tone === 'success' && (
            <Link to="/cart" className="font-medium underline">
              View cart
            </Link>
          )}
        </Alert>
      )}
      {error && <Alert tone="error">{error}</Alert>}

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full divide-y divide-slate-200 text-sm">
          <caption className="sr-only">Catalogue items with prices and stock</caption>
          <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
            <tr>
              <th scope="col" className="px-4 py-3">
                Item
              </th>
              <th scope="col" className="px-4 py-3">
                Stock
              </th>
              <th scope="col" className="px-4 py-3 text-right">
                List price
              </th>
              <th scope="col" className="px-4 py-3">
                Contract price by quantity
              </th>
              <th scope="col" className="px-4 py-3">
                <span className="sr-only">Add to cart</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading && !result && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center">
                  <Spinner label="Loading items" />
                </td>
              </tr>
            )}
            {result?.items.map((item) => (
              <CatalogRow key={item.sku} item={item} canBuy={canBuy} onNotice={setNotice} />
            ))}
            {result && !loading && result.items.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-10 text-center text-slate-600">
                  No items match {anyFilter ? 'these filters' : 'your search'}.{' '}
                  {anyFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchText('');
                        setParams(new URLSearchParams(), { replace: true });
                      }}
                      className="font-medium text-indigo-700 hover:underline"
                    >
                      Clear filters
                    </button>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {result && result.totalPages > 1 && (
        <nav
          aria-label="Pages"
          className="flex items-center justify-between text-sm text-slate-600"
        >
          <span>
            {result.total} items · page {result.page} of {result.totalPages}
          </span>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              disabled={result.page <= 1 || loading}
              onClick={() => setFilters({ page: result.page - 1 })}
            >
              Previous
            </Button>
            <Button
              variant="secondary"
              disabled={result.page >= result.totalPages || loading}
              onClick={() => setFilters({ page: result.page + 1 })}
            >
              Next
            </Button>
          </div>
        </nav>
      )}
    </div>
  );
}

function CatalogRow({ item, canBuy, onNotice }) {
  const [qty, setQty] = useState('1');
  const [adding, setAdding] = useState(false);
  const quantity = parseQuantity(qty);
  const appliedMin = quantity ? appliedTierMin(item.tiers, quantity) : null;

  async function add() {
    if (!quantity) return;
    setAdding(true);
    try {
      await addToCart(item.sku, quantity);
      onNotice({ tone: 'success', text: `Added ${quantity} × ${item.name} to your cart.` });
    } catch (err) {
      onNotice({ tone: 'error', text: errorMessage(err) });
    } finally {
      setAdding(false);
    }
  }

  return (
    <tr className="align-top">
      <td className="px-4 py-3">
        <Link
          to={`/catalog/${encodeURIComponent(item.sku)}`}
          className="font-medium text-slate-900 hover:text-indigo-700 hover:underline"
        >
          {item.name}
        </Link>
        <p className="text-xs text-slate-500">
          {item.sku} · {item.category}
        </p>
      </td>
      <td className="px-4 py-3">
        <StockBadge status={item.stockStatus} stock={item.stock} />
        <p className="mt-1 text-xs text-slate-500">Lead time {item.leadTimeDays} d</p>
      </td>
      <td className="px-4 py-3 text-right">
        <span className={item.onContract ? 'text-slate-400 line-through' : 'text-slate-900'}>
          {formatINR(item.listPrice)}
        </span>
        {item.onContract && (
          <span className="sr-only"> (list price, you pay the contract price)</span>
        )}
      </td>
      <td className="px-4 py-3">
        <TierPrices tiers={item.tiers} appliedMinQty={appliedMin} compact />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-start justify-end gap-2">
          <QuantityInput
            id={`qty-${item.sku}`}
            label={`Quantity of ${item.name}`}
            value={qty}
            onChange={setQty}
            disabled={!canBuy}
          />
          <Button
            onClick={add}
            loading={adding}
            disabled={!canBuy || !quantity}
            aria-label={`Add ${item.name} to cart`}
            title={canBuy ? undefined : 'Available once your company is verified'}
          >
            Add
          </Button>
        </div>
      </td>
    </tr>
  );
}
