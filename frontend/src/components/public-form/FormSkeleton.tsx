import { Skeleton } from '@/components/ui/skeleton'

/** Placeholder while a public form loads. */
export function FormSkeleton({ questions = 3 }: { questions?: number }) {
  return (
    <div role="status" aria-label="Loading form" className="space-y-6">
      <div className="space-y-3">
        <Skeleton className="h-8 w-3/4" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      {Array.from({ length: questions }, (_, i) => (
        <div key={i} className="space-y-3 rounded-xl border p-4 sm:p-6">
          <Skeleton className="h-5 w-1/2" />
          <Skeleton className="h-12 w-full" />
        </div>
      ))}
      <Skeleton className="h-12 w-full sm:w-40" />
      <span className="sr-only">Loading form…</span>
    </div>
  )
}
