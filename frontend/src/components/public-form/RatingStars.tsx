import { useRef, useState, type KeyboardEvent } from 'react'
import { Star } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'
import { nextRovingIndex } from './rovingKeys'

const STARS = [1, 2, 3, 4, 5] as const
const WORDS: Record<number, string> = { 1: 'Very poor', 2: 'Poor', 3: 'Okay', 4: 'Good', 5: 'Excellent' }

interface RatingStarsProps extends BaseFieldProps {
  value: number | null
  onChange: (value: number) => void
  onBlur?: () => void
}

/**
 * 1-5 star rating with radiogroup semantics: Tab focuses the group,
 * arrow keys / Home / End / digits 1-5 change the rating, Space or Enter selects.
 */
export function RatingStars({ id, label, helpText, required, error, disabled, value, onChange, onBlur }: RatingStarsProps) {
  const { describedBy, labelId } = fieldIds(id, helpText, error)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? value ?? 0
  const focusIndex = value ? value - 1 : 0

  function select(rating: number) {
    onChange(rating)
    refs.current[rating - 1]?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled) return
    if (/^[1-5]$/.test(event.key)) {
      event.preventDefault()
      select(Number(event.key))
      return
    }
    const next = nextRovingIndex(event, index, STARS.length)
    if (next === null) return
    event.preventDefault()
    select(next + 1)
  }

  return (
    <FieldShell id={id} kind="group" label={label} helpText={helpText} required={required} error={error}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <div
          id={id}
          role="radiogroup"
          aria-labelledby={labelId}
          aria-describedby={describedBy}
          aria-required={required || undefined}
          aria-invalid={error ? true : undefined}
          aria-disabled={disabled || undefined}
          className="flex gap-1"
          onMouseLeave={() => setHover(null)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.()
          }}
        >
          {STARS.map((rating, index) => {
            const filled = rating <= shown
            return (
              <button
                key={rating}
                ref={(el) => {
                  refs.current[index] = el
                }}
                type="button"
                role="radio"
                aria-checked={value === rating}
                aria-label={`${rating} star${rating === 1 ? '' : 's'} (${WORDS[rating]})`}
                tabIndex={index === focusIndex ? 0 : -1}
                disabled={disabled}
                onClick={() => select(rating)}
                onKeyDown={(event) => handleKeyDown(event, index)}
                onMouseEnter={() => setHover(rating)}
                className={cn(
                  'flex size-12 items-center justify-center rounded-lg transition-transform outline-none',
                  'focus-visible:ring-[3px] focus-visible:ring-ring hover:scale-110 active:scale-95',
                  'disabled:cursor-not-allowed disabled:opacity-50',
                )}
              >
                <Star
                  aria-hidden="true"
                  className={cn(
                    'size-9 transition-colors',
                    filled ? 'fill-amber-400 text-amber-600' : 'fill-transparent text-muted-foreground',
                  )}
                />
              </button>
            )
          })}
        </div>
        <span className="text-sm text-muted-foreground" aria-hidden="true">
          {shown ? WORDS[shown] : ''}
        </span>
      </div>
    </FieldShell>
  )
}
