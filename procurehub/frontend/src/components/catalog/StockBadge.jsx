import Badge from '../ui/Badge.jsx';

const LABELS = {
  IN_STOCK: ['green', 'In stock'],
  LOW_STOCK: ['amber', 'Low stock'],
  OUT_OF_STOCK: ['red', 'Out of stock'],
};

export default function StockBadge({ status, stock }) {
  const [tone, label] = LABELS[status] ?? ['gray', status];
  return (
    <Badge tone={tone}>
      {label}
      {status === 'LOW_STOCK' && ` (${stock})`}
    </Badge>
  );
}
