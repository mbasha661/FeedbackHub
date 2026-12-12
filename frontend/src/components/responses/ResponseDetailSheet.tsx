import { AlertCircle, Trash2 } from 'lucide-react'
import { SentimentBadge } from '@/components/sentiment/SentimentBadge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useResponse } from '@/hooks/useResponses'
import { getErrorMessage } from '@/services/api'
import type { Question, ResponseItem } from '@/types/api'
import { AnswerValueView } from './AnswerValueView'
import { answerFor, formatSubmittedAt, isTextQuestion } from './answerFormat'

interface ResponseDetailSheetProps {
  formId: string
  token: string
  questions: Question[]
  /** Row from the list, shown immediately; the sheet is open while set */
  response: ResponseItem | null
  onOpenChange: (open: boolean) => void
  onDelete: (response: ResponseItem) => void
}

/** Side sheet with every question and its answer (formatted by type) plus per-answer sentiment. */
export function ResponseDetailSheet({ formId, token, questions, response, onOpenChange, onDelete }: ResponseDetailSheetProps) {
  const detail = useResponse(formId, token, response?.id ?? null, response ?? undefined)
  const item = detail.data ?? response
  const knownIds = new Set(questions.map((q) => q.id))
  const orphanAnswers = item ? item.answers.filter((a) => !knownIds.has(a.questionId)) : []

  return (
    <Sheet open={response !== null} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b">
          <SheetTitle>Response</SheetTitle>
          <SheetDescription>
            {item ? (
              <>
                Submitted <time dateTime={item.submittedAt}>{formatSubmittedAt(item.submittedAt)}</time>
              </>
            ) : (
              'Loading…'
            )}
          </SheetDescription>
          {item?.overallSentiment && (
            <div className="flex items-center gap-2 pt-1 text-sm">
              <span className="text-muted-foreground">Overall:</span>
              <SentimentBadge sentiment={item.overallSentiment} />
            </div>
          )}
        </SheetHeader>

        <div className="flex-1 px-4">
          {detail.isError && !item && (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="size-4" aria-hidden="true" />
              {getErrorMessage(detail.error)}
            </p>
          )}
          {!item ? (
            <div className="space-y-4" aria-hidden="true">
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <dl className="space-y-5">
              {questions.map((q, index) => {
                const answer = answerFor(item, q.id)
                return (
                  <div key={q.id} className="space-y-1.5">
                    {index > 0 && <Separator className="mb-5" />}
                    <dt className="text-sm font-medium break-words">{q.label}</dt>
                    <dd className="space-y-2">
                      <AnswerValueView value={answer?.value} type={q.type} />
                      {answer && isTextQuestion(q.type) && (answer.sentiment || answer.sentimentStatus) && (
                        <SentimentLine answer={answer} />
                      )}
                    </dd>
                  </div>
                )
              })}
              {orphanAnswers.map((answer) => (
                <div key={`orphan-${answer.questionId}`} className="space-y-1.5">
                  <Separator className="mb-5" />
                  <dt className="text-sm font-medium text-muted-foreground italic">Deleted question</dt>
                  <dd className="space-y-2">
                    <AnswerValueView value={answer.value} />
                    {(answer.sentiment || answer.sentimentStatus) && <SentimentLine answer={answer} />}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>

        {item && (
          <SheetFooter className="border-t">
            <Button variant="outline" className="text-destructive hover:text-destructive" onClick={() => onDelete(item)}>
              <Trash2 aria-hidden="true" />
              Delete response
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}

function SentimentLine({ answer }: { answer: ResponseItem['answers'][number] }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <SentimentBadge sentiment={answer.sentiment} score={answer.sentimentScore} status={answer.sentimentStatus} />
      {answer.sentimentScore !== null && (
        <span className="tabular-nums">
          Score {answer.sentimentScore > 0 ? '+' : ''}
          {answer.sentimentScore.toFixed(2)}
        </span>
      )}
      {answer.sentiment && answer.sentimentStatus && answer.sentimentStatus !== 'done' && (
        <span>({answer.sentimentStatus})</span>
      )}
    </div>
  )
}
