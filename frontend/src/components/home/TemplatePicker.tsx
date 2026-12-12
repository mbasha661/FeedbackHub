import { RadioGroup as RadioGroupPrimitive } from 'radix-ui'
import { Check, Info } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { useTemplates } from '@/hooks/useForms'
import { cn } from '@/lib/utils'
import type { FormTemplate, TemplateInfo } from '@/types/api'
import { FALLBACK_TEMPLATES, TEMPLATE_ICONS } from './templates'

interface TemplatePickerProps {
  value: FormTemplate
  onChange: (value: FormTemplate) => void
  /** id of the element labelling the group */
  labelledBy?: string
  disabled?: boolean
}

function isFormTemplate(value: string, templates: readonly TemplateInfo[]): value is FormTemplate {
  return templates.some((template) => template.id === value)
}

function questionCountLabel(count: number): string {
  if (count === 0) return 'No questions'
  return count === 1 ? '1 question' : `${count} questions`
}

/** Radio cards for the templates from GET /templates (built-in fallback list on error). */
export function TemplatePicker({ value, onChange, labelledBy, disabled }: TemplatePickerProps) {
  const { data, isPending, isError } = useTemplates()
  const templates = data && data.length > 0 ? data : FALLBACK_TEMPLATES

  if (isPending) {
    return (
      <div className="grid gap-3 sm:grid-cols-2" aria-busy="true" aria-label="Loading templates">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <RadioGroupPrimitive.Root
        value={value}
        onValueChange={(next) => {
          if (isFormTemplate(next, templates)) onChange(next)
        }}
        aria-labelledby={labelledBy}
        disabled={disabled}
        className="grid gap-3 sm:grid-cols-2"
      >
        {templates.map((template) => {
          const Icon = TEMPLATE_ICONS[template.id] ?? TEMPLATE_ICONS.blank
          const selected = template.id === value
          return (
            <RadioGroupPrimitive.Item
              key={template.id}
              value={template.id}
              aria-describedby={`template-${template.id}-description`}
              className={cn(
                'group relative flex h-full flex-col gap-2 rounded-xl border bg-card p-4 text-left transition-all outline-none',
                'hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm',
                'focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60',
                selected && 'border-primary bg-accent/60 ring-1 ring-primary',
              )}
            >
              <span className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors',
                    selected && 'bg-primary text-primary-foreground',
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">{template.name}</span>
                  <span className="block text-xs text-muted-foreground">{questionCountLabel(template.questionCount)}</span>
                </span>
                <span
                  className={cn(
                    'flex size-5 items-center justify-center rounded-full border transition-colors',
                    selected ? 'border-primary bg-primary text-primary-foreground' : 'border-input',
                  )}
                  aria-hidden="true"
                >
                  {selected && <Check className="size-3" />}
                </span>
              </span>
              <span id={`template-${template.id}-description`} className="text-xs leading-relaxed text-muted-foreground">
                {template.description}
              </span>
            </RadioGroupPrimitive.Item>
          )
        })}
      </RadioGroupPrimitive.Root>
      {isError && (
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Info className="size-3.5" aria-hidden="true" />
          Showing the built-in templates (the template list could not be loaded).
        </p>
      )}
    </div>
  )
}
