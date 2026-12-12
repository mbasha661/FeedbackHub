import { ChevronLeft, ChevronRight, Eye, Trash2 } from 'lucide-react'
import { SentimentBadge } from '@/components/sentiment/SentimentBadge'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { Question, ResponseItem } from '@/types/api'
import { answerFor, answerToText, formatSubmittedAt, truncate } from './answerFormat'

/** How many answer columns to show (the first questions by position). */
const ANSWER_COLUMNS = 3

interface ResponsesTableProps {
  items: ResponseItem[]
  questions: Question[]
  page: number
  pageSize: number
  total: number
  onPageChange: (page: number) => void
  onView: (response: ResponseItem) => void
  onDelete: (response: ResponseItem) => void
  /** True while a new page loads (keeps the old rows visible) */
  fetching?: boolean
}

/** Paginated list of responses: time, overall sentiment, the first answers and actions. */
export function ResponsesTable({
  items,
  questions,
  page,
  pageSize,
  total,
  onPageChange,
  onView,
  onDelete,
  fetching,
}: ResponsesTableProps) {
  const columns = questions.slice(0, ANSWER_COLUMNS)
  const totalPages = Math.max(1, Math.ceil(total / pageSize))
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(page * pageSize, total)

  return (
    <div className="space-y-3">
      <div className={cn('rounded-xl border bg-card transition-opacity', fetching && 'opacity-70')} aria-busy={fetching}>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="whitespace-nowrap">Submitted</TableHead>
              <TableHead>Sentiment</TableHead>
              {columns.map((q, index) => (
                <TableHead
                  key={q.id}
                  className={cn('max-w-56', columnVisibility(index))}
                >
                  <span className="line-clamp-1" title={q.label}>
                    {q.label}
                  </span>
                </TableHead>
              ))}
              <TableHead className="text-right">
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((response) => (
              <TableRow key={response.id} className="cursor-pointer" onClick={() => onView(response)}>
                <TableCell className="whitespace-nowrap">
                  <time dateTime={response.submittedAt}>{formatSubmittedAt(response.submittedAt)}</time>
                </TableCell>
                <TableCell>
                  {response.overallSentiment ? (
                    <SentimentBadge sentiment={response.overallSentiment} />
                  ) : (
                    <OverallStatus response={response} />
                  )}
                </TableCell>
                {columns.map((q, index) => {
                  const text = answerToText(answerFor(response, q.id)?.value, q.type)
                  return (
                    <TableCell
                      key={q.id}
                      className={cn('max-w-56', columnVisibility(index))}
                    >
                      {text ? (
                        <span className="block truncate" title={text}>
                          {truncate(text)}
                        </span>
                      ) : (
                        <span className="text-muted-foreground" aria-label="No answer">
                          –
                        </span>
                      )}
                    </TableCell>
                  )
                })}
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1" onClick={(event) => event.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`View response from ${formatSubmittedAt(response.submittedAt)}`}
                      onClick={() => onView(response)}
                    >
                      <Eye aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="text-muted-foreground hover:text-destructive"
                      aria-label={`Delete response from ${formatSubmittedAt(response.submittedAt)}`}
                      onClick={() => onDelete(response)}
                    >
                      <Trash2 aria-hidden="true" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <nav aria-label="Responses pages" className="flex flex-col items-center justify-between gap-2 sm:flex-row">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          Showing {from}–{to} of {total.toLocaleString()}
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
            <ChevronLeft aria-hidden="true" />
            Previous
          </Button>
          <span className="text-sm tabular-nums text-muted-foreground">
            Page {page} of {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
            Next
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </nav>
    </div>
  )
}

/** Fewer answer columns on small screens: 1 on mobile, 2 from md, 3 from lg. */
function columnVisibility(index: number): string | undefined {
  if (index === 1) return 'hidden md:table-cell'
  if (index >= 2) return 'hidden lg:table-cell'
  return undefined
}

/** When there's no overall label yet: show pending/failed if any text answer is in that state. */
function OverallStatus({ response }: { response: ResponseItem }) {
  const statuses = response.answers.map((a) => a.sentimentStatus)
  const status = statuses.includes('pending') ? 'pending' : statuses.includes('failed') ? 'failed' : null
  if (!status) return <span className="text-muted-foreground">–</span>
  return <SentimentBadge sentiment={null} status={status} />
}
