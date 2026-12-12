import type { ComponentProps } from 'react'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'

type TextAreaProps = BaseFieldProps &
  Omit<ComponentProps<'textarea'>, 'id' | 'required'> & {
    /** Current text, for the character counter */
    length: number
    maxChars: number
  }

/** Multi-line text answer (long_text) with a character counter. Pass `register()` props through. */
export function TextArea({
  id,
  label,
  helpText,
  required,
  error,
  disabled,
  length,
  maxChars,
  ...textareaProps
}: TextAreaProps) {
  const { describedBy } = fieldIds(id, helpText, error)
  const counterId = `${id}-counter`
  const over = length > maxChars
  return (
    <FieldShell
      id={id}
      label={label}
      helpText={helpText}
      required={required}
      error={error}
      aside={
        <p
          id={counterId}
          className={cn('shrink-0 text-xs tabular-nums text-muted-foreground', over && 'font-medium text-destructive')}
        >
          {length.toLocaleString()} / {maxChars.toLocaleString()}
          <span className="sr-only"> characters</span>
        </p>
      }
    >
      <Textarea
        id={id}
        rows={5}
        disabled={disabled}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={[describedBy, counterId].filter(Boolean).join(' ')}
        className="min-h-32 text-base md:text-base"
        {...textareaProps}
      />
    </FieldShell>
  )
}
