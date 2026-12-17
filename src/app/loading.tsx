export default function Loading() {
  return (
    <div className="mx-auto w-full max-w-5xl animate-pulse px-4 py-6 sm:px-6 sm:py-9">
      <div className="mb-6 flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-3.5 w-24 rounded-full bg-slate-200/80" />
          <div className="h-7 w-56 rounded-lg bg-slate-200/90" />
        </div>
        <div className="h-10 w-28 rounded-xl bg-slate-200/80" />
      </div>
      <div className="mb-6 h-24 rounded-2xl bg-slate-200/70" />
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <div className="h-40 rounded-2xl bg-slate-200/65" />
        <div className="h-40 rounded-2xl bg-slate-200/65" />
        <div className="h-40 rounded-2xl bg-slate-200/65" />
      </div>
    </div>
  );
}
