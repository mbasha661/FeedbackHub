import { RadioGroup as UiRadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { cn } from '@/lib/utils'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'

interface RadioGroupProps extends BaseFieldProps {
  options: string[]
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
}

/** Single choice (multiple_choice): one large, tappable row per option. */
export function RadioGroup({ id, label, helpText, required, error, disabled, options, value, onChange, onBlur }: RadioGroupProps) {
  const { describedBy, labelId } = fieldIds(id, helpText, error)
  return (
    <FieldShell id={id} kind="group" label={label} helpText={helpText} required={required} error={error}>
      <UiRadioGroup
        id={id}
        value={value}
        onValueChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        aria-labelledby={labelId}
        aria-describedby={describedBy}
        aria-required={required || undefined}
        aria-invalid={error ? true : undefined}
        className="gap-2"
      >
        {options.map((option, index) => {
          const optionId = `${id}-opt-${index}`
          return (
            <label
              key={option}
              htmlFor={optionId}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-background px-4 py-3 text-base transition-colors hover:bg-accent/50',
                value === option && 'border-primary bg-primary/5',
              )}
            >
              <RadioGroupItem id={optionId} value={option} className="size-5 border-muted-foreground focus-visible:ring-ring" />
              <span className="break-words">{option}</span>
            </label>
          )
        })}
      </UiRadioGroup>
    </FieldShell>
  )
}
