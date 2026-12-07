export default function Spinner({ size = 'md', label }) {
  const dim = size === 'sm' ? 'h-4 w-4' : 'h-6 w-6';
  return (
    <span role={label ? 'status' : undefined} className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={`${dim} animate-spin rounded-full border-2 border-current border-t-transparent opacity-70`}
      />
      {label && <span className="text-sm text-slate-600">{label}…</span>}
    </span>
  );
}
