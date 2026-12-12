import { useRef, type KeyboardEvent } from 'react'
import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'
import { nextRovingIndex } from './rovingKeys'

const CHOICES = [
  { value: 'yes', label: 'Yes', Icon: Check },
  { value: 'no', label: 'No', Icon: X },
] as const

type YesNo = (typeof CHOICES)[number]['value']

interface YesNoToggleProps extends BaseFieldProps {
  value: string
  onChange: (value: YesNo) => void
  onBlur?: () => void
}

/** Two large Yes / No buttons with radiogroup semantics (arrow keys switch). */
export function YesNoToggle({ id, label, helpText, required, error, disabled, value, onChange, onBlur }: YesNoToggleProps) {
  const { describedBy, labelId } = fieldIds(id, helpText, error)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const selectedIndex = CHOICES.findIndex((c) => c.value === value)

  function select(index: number) {
    onChange(CHOICES[index].value)
    refs.current[index]?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled) return
    const next = nextRovingIndex(event, index, CHOICES.length)
    if (next === null) return
    event.preventDefault()
    select(next)
  }

  return (
    <FieldShell id={id} kind="group" label={label} helpText={helpText} required={required} error={error}>
      <div
        id={id}
        role="radiogroup"
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        className="grid grid-cols-2 gap-3 sm:max-w-sm"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) onBlur?.()
        }}
      >
        {CHOICES.map(({ value: choice, label: text, Icon }, index) => {
          const checked = value === choice
          return (
            <button
              key={choice}
              ref={(el) => {
                refs.current[index] = el
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={index === (selectedIndex < 0 ? 0 : selectedIndex) ? 0 : -1}
              disabled={disabled}
              onClick={() => select(index)}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                'flex h-12 items-center justify-center gap-2 rounded-lg border border-muted-foreground bg-background text-base font-medium transition-colors outline-none',
                'hover:bg-accent/50 focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
                checked && 'border-primary bg-primary text-primary-foreground hover:bg-primary/90',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {text}
            </button>
          )
        })}
      </div>
    </FieldShell>
  )
}
