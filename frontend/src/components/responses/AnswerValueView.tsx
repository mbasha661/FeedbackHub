import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { AnswerValue, QuestionType } from '@/types/api'
import { answerToText } from './answerFormat'

/** Renders one answer by question type. Answers are untrusted: always rendered as text. */
export function AnswerValueView({ value, type }: { value: AnswerValue | undefined; type?: QuestionType }) {
  if (value === undefined || (Array.isArray(value) && value.length === 0) || value === '') {
    return <p className="text-sm text-muted-foreground italic">No answer</p>
  }

  if (type === 'rating' && typeof value === 'number') {
    return (
      <div className="flex items-center gap-2">
        <span className="flex" role="img" aria-label={`${value} out of 5 stars`}>
          {[1, 2, 3, 4, 5].map((n) => (
            <Star
              key={n}
              aria-hidden="true"
              className={cn('size-5', n <= value ? 'fill-amber-400 text-amber-400' : 'text-muted-foreground/40')}
            />
          ))}
        </span>
        <span className="text-sm text-muted-foreground tabular-nums">{value}/5</span>
      </div>
    )
  }

  if (Array.isArray(value)) {
    return (
      <ul className="list-disc space-y-0.5 pl-5 text-sm">
        {value.map((item) => (
          <li key={item} className="break-words">
            {item}
          </li>
        ))}
      </ul>
    )
  }

  return <p className="text-sm whitespace-pre-line break-words">{answerToText(value, type)}</p>
}
