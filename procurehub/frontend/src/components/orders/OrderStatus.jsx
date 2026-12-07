import Badge from '../ui/Badge.jsx';

export const PO_STATUS = {
  ISSUED: ['indigo', 'Issued'],
  PARTLY_RECEIVED: ['amber', 'Partly received'],
  RECEIVED: ['green', 'Received'],
  CLOSED: ['gray', 'Closed'],
  CANCELED: ['red', 'Canceled'],
};

export default function OrderStatus({ status }) {
  const [tone, label] = PO_STATUS[status] ?? ['gray', status];
  return <Badge tone={tone}>{label}</Badge>;
}
