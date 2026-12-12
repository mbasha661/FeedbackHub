import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BarChart3, ExternalLink, Inbox, Pencil, RefreshCw, Trash2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { GlassCard } from '@/components/ui/glass-card'
import { Skeleton } from '@/components/ui/skeleton'
import { FormStatusBadge } from '@/components/builder/FormStatusBadge'
import { useForm } from '@/hooks/useForms'
import { updateMyFormTitle, type MyFormEntry } from '@/lib/myForms'
import { getErrorMessage, isApiRequestError, publicFormUrl } from '@/services/api'

interface FormCardProps {
  entry: MyFormEntry
  onRemove: (id: string) => void
}

const dateFormatter = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

function formatDate(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : dateFormatter.format(date)
}

function responsesLabel(count: number): string {
  return count === 1 ? '1 response' : `${count.toLocaleString()} responses`
}

export function FormCardSkeleton() {
  return (
    <GlassCard className="space-y-4" aria-hidden="true">
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-5 w-2/3" />
        <Skeleton className="h-5 w-16 rounded-full" />
      </div>
      <Skeleton className="h-4 w-1/3" />
      <div className="flex gap-2">
        <Skeleton className="h-8 w-20" />
        <Skeleton className="h-8 w-24" />
      </div>
    </GlassCard>
  )
}

/** One saved form: live title, status and response count from GET /forms/{id}. */
export function FormCard({ entry, onRemove }: FormCardProps) {
  const { data: form, error, isPending, isError, refetch, isFetching } = useForm(entry.id, entry.token)
  const manageBase = `/manage/${encodeURIComponent(entry.id)}`

  useEffect(() => {
    if (form && form.title !== entry.title) updateMyFormTitle(entry.id, form.title)
  }, [form, entry.id, entry.title])

  if (isPending) return <FormCardSkeleton />

  if (isError) {
    const gone = isApiRequestError(error) && (error.status === 403 || error.status === 404)
    return (
      <GlassCard className="flex h-full flex-col gap-3 border-dashed">
        <div className="flex items-start gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 space-y-1">
            <h3 className="truncate font-semibold">{entry.title}</h3>
            <p className="text-sm text-muted-foreground">
              {gone
                ? 'This form was deleted, or the saved manage link no longer works.'
                : getErrorMessage(error)}
            </p>
          </div>
        </div>
        <div className="mt-auto flex flex-wrap gap-2">
          {gone ? (
            <Button type="button" variant="outline" size="sm" onClick={() => onRemove(entry.id)}>
              <Trash2 aria-hidden="true" />
              Remove from list
            </Button>
          ) : (
            <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
              <RefreshCw className={isFetching ? 'animate-spin' : undefined} aria-hidden="true" />
              Retry
            </Button>
          )}
        </div>
      </GlassCard>
    )
  }

  const published = form.status === 'published'
  const questionCount = form.questions.length

  return (
    <GlassCard interactive className="flex h-full flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <h3 className="min-w-0 font-semibold leading-snug">
          <Link
            to={manageBase}
            className="line-clamp-2 rounded-sm hover:text-primary focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            {form.title}
          </Link>
        </h3>
        <FormStatusBadge status={form.status} />
      </div>

      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <dt className="sr-only">Responses</dt>
          <Inbox className="size-3.5" aria-hidden="true" />
          <dd className="font-medium text-foreground">{responsesLabel(form.responseCount)}</dd>
        </div>
        <div>
          <dt className="sr-only">Questions</dt>
          <dd>{questionCount === 1 ? '1 question' : `${questionCount} questions`}</dd>
        </div>
        <div>
          <dt className="sr-only">Created</dt>
          <dd>{formatDate(form.createdAt)}</dd>
        </div>
      </dl>

      <div className="mt-auto flex flex-wrap gap-2">
        <Button asChild size="sm">
          <Link to={manageBase}>
            <Pencil aria-hidden="true" />
            Edit
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link to={`${manageBase}/responses`}>
            <Inbox aria-hidden="true" />
            Responses
          </Link>
        </Button>
        <Button asChild variant="ghost" size="sm">
          <Link to={`${manageBase}/insights`}>
            <BarChart3 aria-hidden="true" />
            Insights
          </Link>
        </Button>
        {published && (
          <Button asChild variant="ghost" size="sm">
            <a href={publicFormUrl(form.slug)} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Open<span className="sr-only"> public form (new tab)</span>
            </a>
          </Button>
        )}
      </div>
    </GlassCard>
  )
}
