import Badge from '../ui/Badge.jsx';

export const STATUS = {
  DRAFT: ['gray', 'Draft'],
  SUBMITTED: ['indigo', 'Awaiting approval'],
  CHANGES_REQUESTED: ['amber', 'Changes requested'],
  APPROVED: ['green', 'Approved'],
  REJECTED: ['red', 'Rejected'],
  ORDERED: ['green', 'Ordered'],
};

export default function RequisitionStatus({ status }) {
  const [tone, label] = STATUS[status] ?? ['gray', status];
  return <Badge tone={tone}>{label}</Badge>;
}
