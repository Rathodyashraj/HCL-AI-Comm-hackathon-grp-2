import Card from '../components/ui/Card.jsx';

/** Temporary role home until the module is built in its phase. */
export default function PlaceholderPage({ title, phase }) {
  return (
    <Card className="max-w-xl">
      <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
      <p className="mt-2 text-sm text-slate-600">This page is built in Phase {phase}.</p>
    </Card>
  );
}
