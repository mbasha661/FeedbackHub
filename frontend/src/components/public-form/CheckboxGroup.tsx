import { Checkbox } from '@/components/ui/checkbox'
import { cn } from '@/lib/utils'
import { FieldShell, type BaseFieldProps } from './FieldShell'
import { fieldIds } from './fieldIds'

interface CheckboxGroupProps extends BaseFieldProps {
  options: string[]
  value: string[]
  onChange: (value: string[]) => void
  onBlur?: () => void
}

/** Multiple choice (checkboxes): one large, tappable row per option. Keeps the options' order. */
export function CheckboxGroup({ id, label, helpText, required, error, disabled, options, value, onChange, onBlur }: CheckboxGroupProps) {
  const { describedBy } = fieldIds(id, helpText, error)

  function toggle(option: string, checked: boolean) {
    const next = checked ? [...value.filter((v) => v !== option), option] : value.filter((v) => v !== option)
    onChange(options.filter((o) => next.includes(o)))
  }

  return (
    <FieldShell id={id} kind="group" label={label} helpText={helpText} required={required} error={error}>
      <div id={id} role="group" aria-describedby={describedBy} className="grid gap-2">
        {options.map((option, index) => {
          const optionId = `${id}-opt-${index}`
          const checked = value.includes(option)
          return (
            <label
              key={option}
              htmlFor={optionId}
              className={cn(
                'flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border bg-background px-4 py-3 text-base transition-colors hover:bg-accent/50',
                checked && 'border-primary bg-primary/5',
              )}
            >
              <Checkbox
                id={optionId}
                checked={checked}
                disabled={disabled}
                onCheckedChange={(state) => toggle(option, state === true)}
                onBlur={onBlur}
                aria-invalid={error ? true : undefined}
                className="size-5 border-muted-foreground focus-visible:ring-ring"
              />
              <span className="break-words">{option}</span>
            </label>
          )
        })}
      </div>
    </FieldShell>
  )
}
