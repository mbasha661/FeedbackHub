import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Lightbulb, QrCode, RefreshCw, Share2, Trash2, TriangleAlert } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { AddQuestionMenu } from '@/components/builder/AddQuestionMenu'
import { FormHeaderEditor } from '@/components/builder/FormHeaderEditor'
import { PublishBar, type BuilderLocationState } from '@/components/builder/PublishBar'
import { QuestionList } from '@/components/builder/QuestionList'
import { focusQuestion } from '@/components/builder/questionMeta'
import { QrCodePanel } from '@/components/share/QrCodePanel'
import { ShareDialog } from '@/components/share/ShareDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { GlassCard } from '@/components/ui/glass-card'
import { Skeleton } from '@/components/ui/skeleton'
import { useForm } from '@/hooks/useForms'
import { useManageContext } from '@/hooks/useManageContext'
import { removeMyForm } from '@/lib/myForms'
import { getErrorMessage, isApiRequestError } from '@/services/api'
import type { Form } from '@/types/api'

function BuilderSkeleton() {
  return (
    <div role="status" aria-label="Loading form" className="space-y-6">
      <Skeleton className="h-12 w-full rounded-xl" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-4">
          <Skeleton className="h-56 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
          <Skeleton className="h-44 rounded-xl" />
        </div>
        <Skeleton className="hidden h-80 rounded-xl lg:block" />
      </div>
    </div>
  )
}

function BuilderError({ error, formId, onRetry }: { error: unknown; formId: string; onRetry: () => void }) {
  const navigate = useNavigate()
  const status = isApiRequestError(error) ? error.status : 0
  const noAccess = status === 401 || status === 403 || status === 404
  const title = status === 404 ? 'Form not found' : noAccess ? 'This manage link does not work' : 'Could not load the form'
  const description =
    status === 404
      ? 'It may have been deleted. If you saved it in this browser, you can remove it from your list.'
      : noAccess
        ? 'The saved manage token is not valid for this form. Open the original manage link again.'
        : getErrorMessage(error)

  return (
    <PageWrapper size="sm">
      <Card>
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <TriangleAlert className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>{title}</CardTitle>
          <CardDescription>{description}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {noAccess ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                removeMyForm(formId)
                navigate('/', { replace: true })
              }}
            >
              <Trash2 aria-hidden="true" />
              Remove from my forms
            </Button>
          ) : (
            <Button type="button" variant="outline" onClick={onRetry}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          )}
          <Button asChild variant="ghost">
            <Link to="/">Back to my forms</Link>
          </Button>
        </CardContent>
      </Card>
    </PageWrapper>
  )
}

interface BuilderContentProps {
  form: Form
  token: string
}

function BuilderContent({ form, token }: BuilderContentProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const locationState = location.state as BuilderLocationState | null
  const [share, setShare] = useState<{ open: boolean; variant: 'share' | 'created' }>(() => ({
    open: Boolean(locationState?.showManageLink),
    variant: locationState?.showManageLink ? 'created' : 'share',
  }))

  const openShare = () => setShare({ open: true, variant: 'share' })
  const handleShareChange = (open: boolean) => {
    setShare((current) => ({ ...current, open }))
    if (!open && locationState?.showManageLink) {
      // Don't show the "save your link" dialog again on refresh / back
      navigate(location.pathname, { replace: true, state: null })
    }
  }

  return (
    <PageWrapper className="pt-0">
      <PublishBar form={form} token={token} onShare={openShare} />

      <div className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-6">
          <FormHeaderEditor key={form.id} form={form} token={token} />
          <section aria-labelledby="questions-heading" className="space-y-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="questions-heading" className="text-lg font-semibold tracking-tight">
                Questions
              </h2>
              {form.questions.length > 1 && (
                <p className="hidden text-xs text-muted-foreground sm:block">Drag the handle to reorder</p>
              )}
            </div>
            <QuestionList formId={form.id} token={token} questions={form.questions} />
          </section>
          <AddQuestionMenu
            formId={form.id}
            token={token}
            questionCount={form.questions.length}
            onAdded={focusQuestion}
          />
        </div>

        <aside aria-label="Sharing" className="space-y-4 lg:sticky lg:top-32 lg:self-start">
          <GlassCard className="space-y-4">
            <div className="flex items-center gap-2">
              <QrCode className="size-4 text-primary" aria-hidden="true" />
              <h2 className="text-sm font-semibold">QR code</h2>
            </div>
            <QrCodePanel slug={form.slug} title={form.title} status={form.status} />
            <Button type="button" variant="outline" className="w-full" onClick={openShare}>
              <Share2 aria-hidden="true" />
              Links &amp; manage link
            </Button>
          </GlassCard>
          <div className="flex gap-3 rounded-xl border bg-muted/30 p-4 text-sm text-muted-foreground">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
            <p>
              Keep it short: a rating plus one comment box gets the most answers. Long-text answers are scored for
              sentiment by AI.
            </p>
          </div>
        </aside>
      </div>

      <ShareDialog
        open={share.open}
        onOpenChange={handleShareChange}
        form={form}
        manageToken={token}
        variant={share.variant}
      />
    </PageWrapper>
  )
}

export default function BuilderPage() {
  const { formId, token } = useManageContext()
  const { data: form, error, isPending, isError, refetch } = useForm(formId, token)

  if (isPending) {
    return (
      <PageWrapper>
        <BuilderSkeleton />
      </PageWrapper>
    )
  }
  if (isError) return <BuilderError error={error} formId={formId} onRetry={() => void refetch()} />

  // Remount per form so local drafts never leak between forms (e.g. after Duplicate)
  return <BuilderContent key={form.id} form={form} token={token} />
}
