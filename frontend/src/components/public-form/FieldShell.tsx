import type { ReactNode } from 'react'
import { fieldIds } from './fieldIds'

/** Props shared by every field component. */
export interface BaseFieldProps {
  /** DOM id of the control (or group) */
  id: string
  label: string
  helpText?: string | null
  required?: boolean
  error?: string
  disabled?: boolean
}

export function RequiredMark({ required }: { required?: boolean }) {
  if (!required) return null
  return (
    <>
      <span aria-hidden="true" className="ml-0.5 text-destructive">
        *
      </span>
      <span className="sr-only"> (required)</span>
    </>
  )
}

interface FieldShellProps extends BaseFieldProps {
  children: ReactNode
  /** "group" renders a fieldset + legend (radio/checkbox/rating/yes-no); "single" a label */
  kind?: 'single' | 'group'
  /** Shown under the control, right-aligned (e.g. the character counter) */
  aside?: ReactNode
}

const labelClass = 'text-base font-medium leading-snug text-foreground'

/** Label/legend, help text, the control and its error message, wired for screen readers. */
export function FieldShell({ id, label, helpText, required, error, children, kind = 'single', aside }: FieldShellProps) {
  const { helpId, errorId, labelId } = fieldIds(id, helpText, error)

  const rest = (
    <>
      {helpText && (
        <p id={helpId} className="text-sm text-muted-foreground">
          {helpText}
        </p>
      )}
      <div className="pt-1">{children}</div>
      {(error ?? aside) && (
        <div className="flex items-start justify-between gap-3">
          {error ? (
            <p id={errorId} className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : (
            <span />
          )}
          {aside}
        </div>
      )}
    </>
  )

  if (kind === 'group') {
    return (
      <fieldset className="min-w-0 space-y-2">
        <legend id={labelId} className={labelClass}>
          {label}
          <RequiredMark required={required} />
        </legend>
        {rest}
      </fieldset>
    )
  }
  return (
    <div className="space-y-2">
      <label id={labelId} htmlFor={id} className={`block ${labelClass}`}>
        {label}
        <RequiredMark required={required} />
      </label>
      {rest}
    </div>
  )
}
