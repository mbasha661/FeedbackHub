import { useId, useState } from 'react'
import { AlertCircle, Check, Loader2 } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback'
import { useUpdateForm } from '@/hooks/useForms'
import { cn } from '@/lib/utils'
import type { Form } from '@/types/api'
import { AUTOSAVE_DELAY_MS } from './questionMeta'

const MAX_TITLE = 200
const MAX_DESCRIPTION = 2000
const MAX_THANK_YOU = 500

interface FormHeaderEditorProps {
  form: Form
  token: string
}

interface HeaderDraft {
  title: string
  description: string
  thankYouMessage: string
}

interface HeaderErrors {
  title?: string
  description?: string
  thankYouMessage?: string
}

function validate(draft: HeaderDraft): HeaderErrors {
  const errors: HeaderErrors = {}
  const title = draft.title.trim()
  if (!title) errors.title = 'Your form needs a title'
  else if (title.length > MAX_TITLE) errors.title = `Keep the title under ${MAX_TITLE} characters`
  if (draft.description.trim().length > MAX_DESCRIPTION)
    errors.description = `Keep the description under ${MAX_DESCRIPTION.toLocaleString()} characters`
  if (draft.thankYouMessage.trim().length > MAX_THANK_YOU)
    errors.thankYouMessage = `Keep the message under ${MAX_THANK_YOU} characters`
  return errors
}

function emptyToNull(value: string): string | null {
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

/** Title, description and thank-you message, autosaved after a short pause. */
export function FormHeaderEditor({ form, token }: FormHeaderEditorProps) {
  const ids = useId()
  const updateForm = useUpdateForm(form.id, token)
  const [draft, setDraft] = useState<HeaderDraft>(() => ({
    title: form.title,
    description: form.description ?? '',
    thankYouMessage: form.thankYouMessage ?? '',
  }))
  const [waiting, setWaiting] = useState(false)
  const errors = validate(draft)
  const hasErrors = Object.keys(errors).length > 0

  const save = useDebouncedCallback((next: HeaderDraft) => {
    setWaiting(false)
    updateForm.mutate({
      title: next.title.trim(),
      description: emptyToNull(next.description),
      thankYouMessage: emptyToNull(next.thankYouMessage),
    })
  }, AUTOSAVE_DELAY_MS)

  const change = (field: keyof HeaderDraft, value: string) => {
    const next = { ...draft, [field]: value }
    setDraft(next)
    if (Object.keys(validate(next)).length > 0) {
      save.cancel()
      setWaiting(false)
      return
    }
    setWaiting(true)
    save.schedule(next)
  }

  const titleId = `${ids}-title`
  const descriptionId = `${ids}-description`
  const thanksId = `${ids}-thanks`

  let status: { icon: typeof Check; text: string; className: string; spin?: boolean } | null = null
  if (hasErrors) status = { icon: AlertCircle, text: 'Fix the errors to save', className: 'text-amber-600 dark:text-amber-400' }
  else if (waiting || updateForm.isPending)
    status = { icon: Loader2, text: 'Saving…', className: 'text-muted-foreground', spin: true }
  else if (updateForm.isError) status = { icon: AlertCircle, text: 'Not saved', className: 'text-destructive' }
  else if (updateForm.isSuccess) status = { icon: Check, text: 'All changes saved', className: 'text-emerald-600 dark:text-emerald-400' }

  return (
    <section aria-labelledby={`${ids}-heading`} className="space-y-4 rounded-xl border bg-card p-4 shadow-sm sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 id={`${ids}-heading`} className="text-sm font-semibold text-muted-foreground uppercase">
          Form details
        </h2>
        {status && (
          <span role="status" className={cn('flex items-center gap-1 text-xs', status.className)}>
            <status.icon className={cn('size-3', status.spin && 'animate-spin')} aria-hidden="true" />
            {status.text}
          </span>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={titleId}>Title</Label>
        <Input
          id={titleId}
          value={draft.title}
          maxLength={MAX_TITLE}
          onChange={(event) => change('title', event.target.value)}
          aria-invalid={errors.title ? true : undefined}
          aria-describedby={errors.title ? `${titleId}-error` : undefined}
          className="h-11 text-lg font-semibold"
        />
        {errors.title && (
          <p id={`${titleId}-error`} className="text-xs text-destructive">
            {errors.title}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={descriptionId}>
          Description <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id={descriptionId}
          rows={2}
          value={draft.description}
          maxLength={MAX_DESCRIPTION}
          placeholder="Tell customers why their feedback matters."
          onChange={(event) => change('description', event.target.value)}
          aria-invalid={errors.description ? true : undefined}
          aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
        />
        {errors.description && (
          <p id={`${descriptionId}-error`} className="text-xs text-destructive">
            {errors.description}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <Label htmlFor={thanksId}>
          Thank-you message <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id={thanksId}
          value={draft.thankYouMessage}
          maxLength={MAX_THANK_YOU}
          placeholder="Thanks for your feedback!"
          onChange={(event) => change('thankYouMessage', event.target.value)}
          aria-invalid={errors.thankYouMessage ? true : undefined}
          aria-describedby={errors.thankYouMessage ? `${thanksId}-error` : `${thanksId}-hint`}
        />
        {errors.thankYouMessage ? (
          <p id={`${thanksId}-error`} className="text-xs text-destructive">
            {errors.thankYouMessage}
          </p>
        ) : (
          <p id={`${thanksId}-hint`} className="text-xs text-muted-foreground">
            Shown after someone submits the form.
          </p>
        )}
      </div>
    </section>
  )
}
