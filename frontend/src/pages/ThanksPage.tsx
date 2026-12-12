import { useLocation, useParams } from 'react-router-dom'
import { CheckCircle2 } from 'lucide-react'
import { PlainPageWrapper } from '@/components/layout/PlainPageWrapper'
import { PoweredBy } from '@/components/public-form/PoweredBy'
import { isThanksState } from '@/components/public-form/thanksState'
import { Skeleton } from '@/components/ui/skeleton'
import { usePublicForm } from '@/hooks/usePublicForm'

const DEFAULT_MESSAGE = 'Your response has been recorded.'

/** /f/:slug/thanks: the form's thank-you message (from router state, or fetched on a direct visit). */
export default function ThanksPage() {
  const { slug } = useParams<{ slug: string }>()
  const location = useLocation()
  const state: unknown = location.state
  const fromState = isThanksState(state) ? state : null
  // Only fetch when the user landed here directly (no router state).
  const formQuery = usePublicForm(fromState ? undefined : slug)

  const loading = !fromState && formQuery.isPending && Boolean(slug)
  const message = fromState ? fromState.thankYouMessage : (formQuery.data?.thankYouMessage ?? null)
  const title = fromState?.title ?? formQuery.data?.title

  return (
    <PlainPageWrapper size="sm" className="py-16 text-center">
      <section aria-live="polite" className="rounded-xl border bg-card px-6 py-12 shadow-xs">
        <CheckCircle2 className="mx-auto mb-4 size-14 text-emerald-500" aria-hidden="true" />
        <h1 className="text-2xl font-semibold tracking-tight">Thank you!</h1>
        {title && <p className="mt-1 text-sm break-words text-muted-foreground">{title}</p>}
        {loading ? (
          <div className="mx-auto mt-4 max-w-sm space-y-2" aria-hidden="true">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="mx-auto h-4 w-2/3" />
          </div>
        ) : (
          <p className="mx-auto mt-4 max-w-md text-base whitespace-pre-line break-words text-foreground/90">
            {message?.trim() ? message : DEFAULT_MESSAGE}
          </p>
        )}
        <p className="mt-6 text-sm text-muted-foreground">You can close this page now.</p>
      </section>
      <PoweredBy />
    </PlainPageWrapper>
  )
}
