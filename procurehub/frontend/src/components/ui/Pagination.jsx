import Button from './Button.jsx';

/** Previous / Next controls for a paginated list. Renders nothing when there is one page. */
export default function Pagination({ page, totalPages, total, label = 'items', onPage, disabled }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <nav aria-label="Pages" className="flex items-center justify-between text-sm text-slate-600">
      <span>
        {total} {label} · page {page} of {totalPages}
      </span>
      <div className="flex gap-2">
        <Button
          variant="secondary"
          disabled={disabled || page <= 1}
          onClick={() => onPage(page - 1)}
        >
          Previous
        </Button>
        <Button
          variant="secondary"
          disabled={disabled || page >= totalPages}
          onClick={() => onPage(page + 1)}
        >
          Next
        </Button>
      </div>
    </nav>
  );
}
