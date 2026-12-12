import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertCircle, Loader2, RotateCw } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { DeleteResponseDialog } from '@/components/responses/DeleteResponseDialog'
import { ExportCsvButton } from '@/components/responses/ExportCsvButton'
import { ResponseDetailSheet } from '@/components/responses/ResponseDetailSheet'
import { ResponsesEmptyState } from '@/components/responses/ResponsesEmptyState'
import { ResponsesTable } from '@/components/responses/ResponsesTable'
import { ResponsesTableSkeleton } from '@/components/responses/ResponsesTableSkeleton'
import { RetryAnalysisButton } from '@/components/responses/RetryAnalysisButton'
import { Button } from '@/components/ui/button'
import { useManageContext } from '@/hooks/useManageContext'
import {
  DEFAULT_PAGE_SIZE,
  hasPendingSentiment,
  hasRetryableSentiment,
  useFormForLabels,
  useResponses,
} from '@/hooks/useResponses'
import { getErrorMessage } from '@/services/api'
import type { ResponseItem } from '@/types/api'

function parsePage(raw: string | null): number {
  const n = Number(raw)
  return Number.isInteger(n) && n >= 1 ? n : 1
}

/** /manage/:id/responses: browse, inspect, delete and export responses. */
export default function ResponsesPage() {
  const { formId, token } = useManageContext()
  const [searchParams, setSearchParams] = useSearchParams()
  const page = parsePage(searchParams.get('page'))

  const formQuery = useFormForLabels(formId, token)
  const responses = useResponses(formId, token, page, DEFAULT_PAGE_SIZE)
  const [selected, setSelected] = useState<ResponseItem | null>(null)
  const [toDelete, setToDelete] = useState<ResponseItem | null>(null)

  const questions = useMemo(
    () => [...(formQuery.data?.questions ?? [])].sort((a, b) => a.position - b.position),
    [formQuery.data],
  )
  const items = useMemo(() => responses.data?.items ?? [], [responses.data])
  const total = responses.data?.total ?? 0
  // Keep the open sheet in sync with polled data.
  const selectedFresh = selected ? (items.find((r) => r.id === selected.id) ?? selected) : null
  const pending = hasPendingSentiment(items)

  function setPage(next: number) {
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev)
        if (next <= 1) params.delete('page')
        else params.set('page', String(next))
        return params
      },
      { replace: true },
    )
  }

  function handleDeleted(responseId: string) {
    if (selected?.id === responseId) setSelected(null)
    if (items.length === 1 && page > 1) setPage(page - 1)
  }

  const actions = (
    <>
      {hasRetryableSentiment(items) && (
        <RetryAnalysisButton formId={formId} token={token} onQueued={() => responses.restartPolling()} />
      )}
      <ExportCsvButton formId={formId} token={token} disabled={total === 0} />
    </>
  )

  let body
  if (responses.isError && !responses.data) {
    body = (
      <section role="alert" className="rounded-xl border bg-card px-6 py-12 text-center">
        <AlertCircle className="mx-auto mb-3 size-10 text-destructive" aria-hidden="true" />
        <h2 className="text-lg font-semibold">Couldn&apos;t load responses</h2>
        <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">{getErrorMessage(responses.error)}</p>
        <Button variant="outline" className="mt-6" onClick={() => void responses.refetch()}>
          <RotateCw aria-hidden="true" />
          Try again
        </Button>
      </section>
    )
  } else if (!responses.data || (formQuery.isPending && !formQuery.isError)) {
    body = <ResponsesTableSkeleton />
  } else if (total === 0) {
    body = <ResponsesEmptyState slug={formQuery.data?.slug} status={formQuery.data?.status} />
  } else {
    body = (
      <>
        {formQuery.isError && (
          <p role="alert" className="mb-3 text-sm text-destructive">
            Question labels couldn&apos;t be loaded: {getErrorMessage(formQuery.error)}
          </p>
        )}
        <ResponsesTable
          items={items}
          questions={questions}
          page={page}
          pageSize={DEFAULT_PAGE_SIZE}
          total={total}
          onPageChange={setPage}
          onView={setSelected}
          onDelete={setToDelete}
          fetching={responses.isPlaceholderData}
        />
      </>
    )
  }

  return (
    <PageWrapper
      title="Responses"
      description={
        responses.data
          ? `${total.toLocaleString()} response${total === 1 ? '' : 's'}${formQuery.data ? ` to “${formQuery.data.title}”` : ''}`
          : 'Browse, inspect and export responses.'
      }
      actions={actions}
    >
      {pending && (
        <p role="status" className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Some answers are still being analyzed. This page refreshes for up to 2 minutes.
        </p>
      )}
      {body}

      <ResponseDetailSheet
        formId={formId}
        token={token}
        questions={questions}
        response={selectedFresh}
        onOpenChange={(open) => !open && setSelected(null)}
        onDelete={setToDelete}
      />
      <DeleteResponseDialog
        formId={formId}
        token={token}
        response={toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        onDeleted={handleDeleted}
      />
    </PageWrapper>
  )
}
