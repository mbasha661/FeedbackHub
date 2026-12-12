import { useMemo, useState } from 'react'
import { SentimentBadge } from '@/components/sentiment/SentimentBadge'
import { Button } from '@/components/ui/button'
import { StackedMeterBar } from '@/components/charts/MeterBar'
import { formatCount, formatDateTime, formatPercent, formatRelative, percentOf } from '@/components/charts/format'
import { SENTIMENT_META } from '@/components/charts/sentimentStyles'
import { SENTIMENT_ORDER } from '@/lib/sentiment'
import type { QuestionInsight, Sentiment } from '@/types'

type TextInsight = Extract<QuestionInsight, { type: 'short_text' | 'long_text' }>
type Filter = 'all' | Sentiment

interface TextAnswersListProps {
  insight: TextInsight
  /** When false, hide the sentiment filter, badges and mini-bar. */
  sentimentEnabled: boolean
}

/** Latest written answers (plain text) with a sentiment filter and a sentiment mini-bar. */
export function TextAnswersList({ insight, sentimentEnabled }: TextAnswersListProps) {
  const [filter, setFilter] = useState<Filter>('all')

  const latestCounts = useMemo(() => {
    const counts: Record<Sentiment, number> = { positive: 0, neutral: 0, negative: 0 }
    for (const answer of insight.latest) if (answer.sentiment) counts[answer.sentiment] += 1
    return counts
  }, [insight.latest])

  const activeFilter: Filter = sentimentEnabled ? filter : 'all'
  const answers = activeFilter === 'all' ? insight.latest : insight.latest.filter((a) => a.sentiment === activeFilter)
  const analyzedTotal = SENTIMENT_ORDER.reduce((sum, s) => sum + insight.sentimentCounts[s], 0)
  const filters: { value: Filter; label: string; count: number }[] = [
    { value: 'all', label: 'All', count: insight.latest.length },
    ...SENTIMENT_ORDER.map((s) => ({ value: s, label: SENTIMENT_META[s].label, count: latestCounts[s] })),
  ]

  return (
    <div className="space-y-4">
      {sentimentEnabled && analyzedTotal > 0 && (
        <div className="space-y-2">
          <StackedMeterBar
            segments={SENTIMENT_ORDER.map((s) => ({
              key: s,
              value: insight.sentimentCounts[s],
              fillClassName: SENTIMENT_META[s].fill,
            }))}
          />
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Sentiment of all answers">
            {SENTIMENT_ORDER.map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2 rounded-full ${SENTIMENT_META[s].swatch}`} />
                {SENTIMENT_META[s].label}{' '}
                <span className="tabular-nums text-foreground">{formatCount(insight.sentimentCounts[s])}</span>
                <span className="tabular-nums">({formatPercent(percentOf(insight.sentimentCounts[s], analyzedTotal))})</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {sentimentEnabled && insight.latest.length > 0 && (
        <div role="group" aria-label="Filter answers by sentiment" className="flex flex-wrap gap-2">
          {filters.map((f) => (
            <Button
              key={f.value}
              type="button"
              size="sm"
              variant={activeFilter === f.value ? 'default' : 'outline'}
              aria-pressed={activeFilter === f.value}
              onClick={() => setFilter(f.value)}
            >
              {f.label}
              <span className="tabular-nums opacity-70">{f.count}</span>
            </Button>
          ))}
        </div>
      )}

      {insight.latest.length === 0 ? (
        <p className="text-sm text-muted-foreground">No written answers yet.</p>
      ) : answers.length === 0 ? (
        <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground" role="status">
          No {activeFilter} answers among the latest {insight.latest.length}.
        </p>
      ) : (
        <ul
          className="max-h-96 divide-y overflow-y-auto rounded-lg border"
          aria-label="Written answers"
          tabIndex={0}
        >
          {answers.map((answer) => (
            <li key={answer.responseId} className="space-y-2 p-3">
              <p className="text-sm break-words whitespace-pre-wrap">{answer.value}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {sentimentEnabled && <SentimentBadge sentiment={answer.sentiment} score={answer.sentimentScore} />}
                <time dateTime={answer.submittedAt} title={formatDateTime(answer.submittedAt)}>
                  {formatRelative(answer.submittedAt)}
                </time>
              </div>
            </li>
          ))}
        </ul>
      )}

      {insight.answered > insight.latest.length && (
        <p className="text-xs text-muted-foreground">
          Showing the latest {insight.latest.length} of {formatCount(insight.answered)} answers. See all in Responses.
        </p>
      )}
    </div>
  )
}
