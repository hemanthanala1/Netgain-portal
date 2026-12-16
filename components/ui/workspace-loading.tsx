export function WorkspaceLoading() {
  return (
    <div role="status" className="w-full space-y-5 motion-safe:animate-pulse">
      <span className="sr-only">Loading workspace…</span>
      <div className="h-8 w-2/5 max-w-64 rounded-lg bg-muted" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[1, 2, 3, 4].map(n => <div key={n} className="h-28 rounded-2xl border border-foreground/5 bg-card p-4">
          <div className="mb-4 h-3 w-3/4 rounded-full bg-muted" />
          <div className="h-6 w-1/2 rounded-md bg-muted" />
        </div>)}
      </div>
      <div className="h-56 rounded-2xl border border-foreground/5 bg-card" />
    </div>
  )
}
