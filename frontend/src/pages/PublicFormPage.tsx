import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { AlertCircle, RotateCw } from 'lucide-react'
import { toast } from 'sonner'
import { PlainPageWrapper } from '@/components/layout/PlainPageWrapper'
import { ClosedNotice } from '@/components/public-form/ClosedNotice'
import { FormNotFound } from '@/components/public-form/FormNotFound'
import { FormRenderer } from '@/components/public-form/FormRenderer'
import { FormSkeleton } from '@/components/public-form/FormSkeleton'
import { PoweredBy } from '@/components/public-form/PoweredBy'
import { serverErrorsByQuestion } from '@/components/public-form/formSchema'
import type { ThanksState } from '@/components/public-form/thanksState'
import { Button } from '@/components/ui/button'
import { usePublicForm, useSubmitResponse } from '@/hooks/usePublicForm'
import { getErrorMessage, isApiRequestError } from '@/services/api'
import type { SubmitResponse } from '@/types/api'

/** /f/:slug: the public feedback form people open from a link or QR code. */
export default function PublicFormPage() {
  const { slug } = useParams<{ slug: string }>()
  const navigate = useNavigate()
  const formQuery = usePublicForm(slug)
  const submit = useSubmitResponse(slug)
  const [serverErrors, setServerErrors] = useState<Record<number, string> | undefined>(undefined)
  const form = formQuery.data

  useEffect(() => {
    if (!form) return
    const previous = document.title
    document.title = `${form.title} · FeedbackHub`
    return () => {
      document.title = previous
    }
  }, [form])

  function handleSubmit(answers: SubmitResponse['answers'], meta?: { website: string }) {
    if (!form || !slug) return
    const body: SubmitResponse = { answers }
    if (meta?.website) body.website = meta.website
    setServerErrors(undefined)
    submit.mutate(body, {
      onSuccess: () => {
        const state: ThanksState = { thankYouMessage: form.thankYouMessage, title: form.title }
        navigate(`/f/${encodeURIComponent(slug)}/thanks`, { state, replace: true })
      },
      onError: (error) => {
        if (isApiRequestError(error)) {
          if (error.status === 422) {
            const mapped = serverErrorsByQuestion(error.fieldErrors, form.questions.map((q) => q.id))
            if (Object.keys(mapped).length > 0) {
              setServerErrors(mapped)
              toast.error('Some answers need another look.')
              return
            }
            toast.error('Your response could not be saved. Please check your answers and try again.')
            return
          }
          if (error.status === 413) {
            toast.error('Your answers are too long to send. Please shorten them and try again.')
            return
          }
          if (error.status === 429) {
            toast.error("You're sending responses too quickly. Please wait a minute and try again.")
            return
          }
          if (error.status === 409) {
            toast.error('This form stopped accepting responses.')
            void formQuery.refetch()
            return
          }
        }
        toast.error(getErrorMessage(error))
      },
    })
  }

  let content
  if (formQuery.isError) {
    content =
      isApiRequestError(formQuery.error) && formQuery.error.status === 404 ? (
        <FormNotFound />
      ) : (
        <section role="alert" className="rounded-xl border bg-card px-6 py-12 text-center shadow-xs">
          <AlertCircle className="mx-auto mb-3 size-10 text-destructive" aria-hidden="true" />
          <h1 className="text-xl font-semibold tracking-tight">We couldn&apos;t load this form</h1>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">{getErrorMessage(formQuery.error)}</p>
          <Button variant="outline" size="lg" className="mt-6 h-11" onClick={() => void formQuery.refetch()}>
            <RotateCw aria-hidden="true" />
            Try again
          </Button>
        </section>
      )
  } else if (!form) {
    content = <FormSkeleton />
  } else if (form.status === 'closed') {
    content = <ClosedNotice title={form.title} />
  } else {
    content = (
      <FormRenderer
        form={form}
        mode="live"
        submitting={submit.isPending}
        onSubmit={handleSubmit}
        serverErrors={serverErrors}
      />
    )
  }

  return (
    <PlainPageWrapper size="sm" className="py-6 sm:py-10">
      {content}
      <PoweredBy />
    </PlainPageWrapper>
  )
}
