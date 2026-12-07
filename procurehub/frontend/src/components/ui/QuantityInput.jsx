/** Whole-number quantity box (1 to max). Calls onCommit on Enter or when focus leaves. */
export default function QuantityInput({
  id,
  value,
  onChange,
  onCommit,
  max = 10000,
  label = 'Quantity',
  disabled,
  className = '',
}) {
  const invalid =
    value !== '' && (!/^\d+$/.test(String(value)) || Number(value) < 1 || Number(value) > max);
  return (
    <span className="inline-flex flex-col">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        max={max}
        step={1}
        value={value}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        onBlur={() => onCommit?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onCommit?.();
          }
        }}
        className={`w-20 rounded-md border px-2 py-1.5 text-right text-sm focus:outline-none focus:ring-2 disabled:bg-slate-100 ${
          invalid
            ? 'border-red-400 focus:ring-red-200'
            : 'border-slate-300 focus:border-indigo-500 focus:ring-indigo-200'
        } ${className}`}
      />
      {invalid && (
        <span className="mt-0.5 text-[11px] text-red-600" role="alert">
          1 to {max}
        </span>
      )}
    </span>
  );
}

/** Parses the box value to a valid quantity, or null. */
export function parseQuantity(value, max = 10000) {
  if (!/^\d+$/.test(String(value))) return null;
  const n = Number(value);
  return n >= 1 && n <= max ? n : null;
}
