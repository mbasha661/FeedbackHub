import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ExternalLink, RefreshCw, TriangleAlert } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { FormStatusBadge } from '@/components/builder/FormStatusBadge'
import { FormRenderer } from '@/components/public-form/FormRenderer'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useForm } from '@/hooks/useForms'
import { useManageContext } from '@/hooks/useManageContext'
import { getErrorMessage, publicFormUrl } from '@/services/api'
import type { Form, PublicForm } from '@/types/api'

/** What respondents receive from GET /public/forms/{slug}. */
function toPublicForm(form: Form): PublicForm {
  return {
    slug: form.slug,
    title: form.title,
    description: form.description,
    status: form.status,
    thankYouMessage: form.thankYouMessage,
    questions: form.questions,
  }
}

function PreviewSkeleton() {
  return (
    <div role="status" aria-label="Loading preview" className="space-y-6">
      <Skeleton className="h-9 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
      {Array.from({ length: 3 }, (_, i) => (
        <Skeleton key={i} className="h-28 rounded-xl" />
      ))}
    </div>
  )
}

/** /manage/:id/preview: the form exactly as respondents see it (submitting only validates). */
export default function PreviewPage() {
  const { formId, token } = useManageContext()
  const { data: form, error, isPending, isError, refetch } = useForm(formId, token)
  const publicForm = useMemo(() => (form ? toPublicForm(form) : null), [form])

  return (
    <PageWrapper size="sm" className="py-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm" className="-ml-3">
          <Link to="..">
            <ArrowLeft aria-hidden="true" />
            Back to builder
          </Link>
        </Button>
        {form && (
          <div className="flex items-center gap-2">
            <FormStatusBadge status={form.status} />
            {form.status === 'published' && (
              <Button asChild variant="outline" size="sm">
                <a href={publicFormUrl(form.slug)} target="_blank" rel="noopener noreferrer">
                  <ExternalLink aria-hidden="true" />
                  Open live form
                </a>
              </Button>
            )}
          </div>
        )}
      </div>

      {isPending ? (
        <PreviewSkeleton />
      ) : isError ? (
        <section role="alert" className="rounded-xl border bg-card px-6 py-12 text-center shadow-xs">
          <TriangleAlert className="mx-auto mb-3 size-10 text-destructive" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">Could not load the preview</h1>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">{getErrorMessage(error)}</p>
          <Button variant="outline" className="mt-6" onClick={() => void refetch()}>
            <RefreshCw aria-hidden="true" />
            Try again
          </Button>
        </section>
      ) : (
        publicForm && (
          <>
            {form.status !== 'published' && (
              <p className="mb-4 text-sm text-muted-foreground">
                {form.status === 'closed'
                  ? 'This form is closed, so respondents currently see a "closed" notice instead of the questions.'
                  : 'This form is a draft. Publish it from the builder to start collecting responses.'}
              </p>
            )}
            <FormRenderer form={publicForm} mode="preview" />
          </>
        )
      )}
    </PageWrapper>
  )
}
