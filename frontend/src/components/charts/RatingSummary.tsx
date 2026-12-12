import { Star } from 'lucide-react'
import type { QuestionInsight } from '@/types'
import { cn } from '@/lib/utils'
import { MeterBar } from './MeterBar'
import { formatCount, formatPercent, percentOf } from './format'

type RatingInsight = Extract<QuestionInsight, { type: 'rating' }>

interface RatingSummaryProps {
  insight: RatingInsight
}

const RATINGS = [5, 4, 3, 2, 1] as const

/** Big average, star row and a 5→1 distribution with counts. */
export function RatingSummary({ insight }: RatingSummaryProps) {
  const counts = new Map(insight.distribution.map((d) => [d.rating, d.count]))
  const total = insight.distribution.reduce((sum, d) => sum + d.count, 0)
  const average = insight.average
  const filled = average === null ? 0 : Math.round(average)

  return (
    <div className="grid gap-6 sm:grid-cols-[auto_1fr] sm:items-center">
      <div className="text-center sm:pr-4 sm:text-left">
        <p className="text-4xl font-semibold tracking-tight tabular-nums">
          {average === null ? '—' : average.toFixed(1)}
          <span className="text-base font-normal text-muted-foreground"> / 5</span>
        </p>
        <div
          className="mt-1 flex justify-center gap-0.5 sm:justify-start"
          role="img"
          aria-label={average === null ? 'No ratings yet' : `Average rating ${average.toFixed(1)} out of 5`}
        >
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              aria-hidden="true"
              className={cn('size-4', n <= filled ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')}
            />
          ))}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{formatCount(insight.answered)} ratings</p>
      </div>
      <ul className="space-y-1.5" aria-label="Rating distribution">
        {RATINGS.map((rating) => {
          const count = counts.get(rating) ?? 0
          const percent = percentOf(count, total)
          return (
            <li key={rating} className="grid grid-cols-[2.5rem_1fr_5.5rem] items-center gap-3 text-sm">
              <span className="flex items-center gap-1 tabular-nums">
                {rating}
                <Star aria-hidden="true" className="size-3 fill-amber-400 text-amber-400" />
                <span className="sr-only">{rating === 1 ? 'star' : 'stars'}</span>
              </span>
              <MeterBar percent={percent} fillClassName="fill-amber-400" />
              <span className="text-right tabular-nums text-muted-foreground">
                <span className="font-medium text-foreground">{formatCount(count)}</span> · {formatPercent(percent)}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
