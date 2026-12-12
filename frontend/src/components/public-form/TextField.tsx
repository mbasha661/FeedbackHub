import type { ComponentProps } from 'react'
import { Input } from '@/components/ui/input'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'

type TextFieldProps = BaseFieldProps & Omit<ComponentProps<'input'>, 'id' | 'required'> & { maxLength?: number }

/** Single-line text answer (short_text). Pass `register()` props through. */
export function TextField({ id, label, helpText, required, error, disabled, ...inputProps }: TextFieldProps) {
  const { describedBy } = fieldIds(id, helpText, error)
  return (
    <FieldShell id={id} label={label} helpText={helpText} required={required} error={error}>
      <Input
        id={id}
        type="text"
        disabled={disabled}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        className="h-12 text-base md:text-base"
        {...inputProps}
      />
    </FieldShell>
  )
}
