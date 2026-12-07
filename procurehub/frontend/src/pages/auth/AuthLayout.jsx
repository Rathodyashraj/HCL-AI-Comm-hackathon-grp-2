// Centered page frame for sign-in and registration (no sidebar).
export default function AuthLayout({ title, subtitle, wide = false, children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <p className="mb-6 text-2xl font-semibold tracking-tight text-indigo-700">ProcureHub</p>
      <div
        className={`w-full ${wide ? 'max-w-5xl' : 'max-w-md'} rounded-lg border border-slate-200 bg-white p-8 shadow-sm`}
      >
        <h1 className="text-xl font-semibold text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-600">{subtitle}</p>}
        <div className="mt-6">{children}</div>
      </div>
    </div>
  );
}
