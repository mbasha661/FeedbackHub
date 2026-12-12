import { useEffect, useMemo, useState, type JSX } from 'react'
import { Controller, useForm, type FieldErrors } from 'react-hook-form'
import { CheckCircle2, Eye, Loader2, Send } from 'lucide-react'
import { GradientButton } from '@/components/ui/gradient-button'
import type { PublicForm, Question, SubmitResponse } from '@/types/api'
import { CheckboxGroup } from './CheckboxGroup'
import {
  LONG_TEXT_MAX,
  SHORT_TEXT_MAX,
  buildDefaultValues,
  buildFormSchema,
  createResolver,
  HONEYPOT_FIELD,
  fieldName,
  toAnswers,
  type FormValues,
} from './formSchema'
import { RadioGroup } from './RadioGroup'
import { RatingStars } from './RatingStars'
import { TextArea } from './TextArea'
import { TextField } from './TextField'
import { PrivacyNotice } from './PrivacyNotice'
import { YesNoToggle } from './YesNoToggle'

export interface FormRendererProps {
  form: PublicForm
  mode: 'live' | 'preview'
  submitting?: boolean
  /**
   * Live mode only. The optional second argument carries the honeypot value, so callers that want
   * to forward it as `SubmitResponse.website` can; `(answers) => void` handlers work unchanged.
   */
  onSubmit?: (answers: SubmitResponse['answers'], meta?: { website: string }) => void
  /**
   * Optional server-side validation messages keyed by question id
   * (from a 422 `ApiRequestError.fieldErrors`); shown on the matching fields.
   */
  serverErrors?: Record<number, string>
}

/** DOM id for a question's control. */
function controlId(questionId: number): string {
  return `fh-question-${questionId}`
}

function errorMessage(errors: FieldErrors<FormValues>, name: string): string | undefined {
  const message = errors[name]?.message
  return typeof message === 'string' ? message : undefined
}

/** Focus the first invalid question (in display order) so keyboard and screen reader users land on it. */
function focusFirstError(questions: Question[], errors: FieldErrors<FormValues>) {
  const first = questions.find((q) => errors[fieldName(q.id)])
  if (!first) return
  const el = document.getElementById(controlId(first.id))
  if (!el) return
  const target =
    el.matches('input, textarea')
      ? el
      : el.querySelector<HTMLElement>('[tabindex="0"], button:not([disabled]), input:not([disabled])') ?? el
  target.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  target.focus({ preventScroll: true })
}

/**
 * Renders a public form from its questions with client-side validation that mirrors the backend
 * (required, max lengths 500/5000, rating 1-5, options). Used by the public page (`live`) and
 * the builder preview (`preview`: validates only, never calls `onSubmit`).
 */
export function FormRenderer({ form, mode, submitting = false, onSubmit, serverErrors }: FormRendererProps): JSX.Element {
  const questions = useMemo(() => [...form.questions].sort((a, b) => a.position - b.position), [form.questions])
  const resolver = useMemo(() => createResolver(buildFormSchema(questions)), [questions])
  const defaultValues = useMemo(() => buildDefaultValues(questions), [questions])
  // Set to the defaults the preview check passed for, so a change of questions clears it.
  const [previewOkFor, setPreviewOkFor] = useState<FormValues | null>(null)
  const previewOk = previewOkFor === defaultValues
  const isPreview = mode === 'preview'

  const { control, register, handleSubmit, reset, setError, formState } = useForm<FormValues>({
    resolver,
    defaultValues,
    mode: 'onTouched',
    shouldFocusError: false,
  })
  const { errors } = formState

  // Questions changed (e.g. the builder edited them): start over with fresh defaults.
  useEffect(() => {
    reset(defaultValues)
  }, [defaultValues, reset])

  useEffect(() => {
    if (!serverErrors) return
    const known = questions.filter((q) => serverErrors[q.id])
    for (const q of known) setError(fieldName(q.id), { type: 'server', message: serverErrors[q.id] })
    if (known.length > 0) {
      const asErrors: FieldErrors<FormValues> = {}
      for (const q of known) asErrors[fieldName(q.id)] = { type: 'server', message: serverErrors[q.id] }
      focusFirstError(questions, asErrors)
    }
  }, [serverErrors, questions, setError])

  const submit = handleSubmit(
    (values) => {
      if (isPreview) {
        setPreviewOkFor(defaultValues)
        return
      }
      const answers = toAnswers(questions, values)
      // A filled honeypot is passed through so the server can silently drop the response.
      onSubmit?.(answers, { website: values[HONEYPOT_FIELD] })
    },
    (invalid) => {
      setPreviewOkFor(null)
      focusFirstError(questions, invalid)
    },
  )

  const errorCount = questions.filter((q) => errors[fieldName(q.id)]).length

  return (
    <form noValidate onSubmit={submit} aria-label={form.title} className="space-y-6">
      {isPreview && (
        <div
          role="note"
          className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900"
        >
          <Eye className="size-4 shrink-0" aria-hidden="true" />
          Preview, responses aren&apos;t saved.
        </div>
      )}

      <header className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight break-words sm:text-3xl">{form.title}</h1>
        {form.description && (
          <p className="whitespace-pre-line break-words text-muted-foreground">{form.description}</p>
        )}
        {questions.some((q) => q.required) && (
          <p className="text-sm text-muted-foreground">
            <span aria-hidden="true" className="text-destructive">
              *
            </span>{' '}
            Required question
          </p>
        )}
      </header>

      {questions.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-center text-muted-foreground">
          This form has no questions yet.
        </p>
      ) : (
        <ol className="space-y-4">
          {questions.map((q) => {
            const name = fieldName(q.id)
            const id = controlId(q.id)
            const error = errorMessage(errors, name)
            const common = { id, label: q.label, helpText: q.helpText, required: q.required, error, disabled: submitting }
            return (
              <li key={q.id} className="rounded-xl border bg-card p-4 shadow-xs sm:p-6">
                <Controller
                  control={control}
                  name={name}
                  render={({ field }) => {
                    switch (q.type) {
                      case 'short_text':
                        return (
                          <TextField
                            {...common}
                            ref={field.ref}
                            name={field.name}
                            value={typeof field.value === 'string' ? field.value : ''}
                            onChange={(e) => field.onChange(e.target.value)}
                            onBlur={field.onBlur}
                            maxLength={SHORT_TEXT_MAX}
                            autoComplete="off"
                          />
                        )
                      case 'long_text': {
                        const text = typeof field.value === 'string' ? field.value : ''
                        return (
                          <TextArea
                            {...common}
                            ref={field.ref}
                            name={field.name}
                            value={text}
                            length={text.length}
                            maxChars={LONG_TEXT_MAX}
                            onChange={(e) => field.onChange(e.target.value)}
                            onBlur={field.onBlur}
                          />
                        )
                      }
                      case 'multiple_choice':
                        return (
                          <RadioGroup
                            {...common}
                            options={q.options}
                            value={typeof field.value === 'string' ? field.value : ''}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                          />
                        )
                      case 'checkboxes':
                        return (
                          <CheckboxGroup
                            {...common}
                            options={q.options}
                            value={Array.isArray(field.value) ? field.value : []}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                          />
                        )
                      case 'rating':
                        return (
                          <RatingStars
                            {...common}
                            value={typeof field.value === 'number' ? field.value : null}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                          />
                        )
                      case 'yes_no':
                        return (
                          <YesNoToggle
                            {...common}
                            value={typeof field.value === 'string' ? field.value : ''}
                            onChange={field.onChange}
                            onBlur={field.onBlur}
                          />
                        )
                    }
                  }}
                />
              </li>
            )
          })}
        </ol>
      )}

      {/* Honeypot: invisible to people and assistive tech; bots that fill every field reveal themselves. */}
      <div aria-hidden="true" className="absolute -left-[10000px] top-auto size-px overflow-hidden">
        <label htmlFor={HONEYPOT_FIELD}>Leave this field empty</label>
        <input id={HONEYPOT_FIELD} type="text" tabIndex={-1} autoComplete="new-password" {...register(HONEYPOT_FIELD)} />
      </div>

      <div className="space-y-3">
        {errorCount > 0 && (
          <p role="alert" className="text-sm font-medium text-destructive">
            Please fix {errorCount === 1 ? 'the highlighted question' : `the ${errorCount} highlighted questions`}.
          </p>
        )}
        {isPreview && previewOk && (
          <p role="status" className="flex items-center gap-2 text-sm font-medium text-emerald-700">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            All answers are valid. This is a preview, so nothing was saved.
          </p>
        )}
        {!isPreview && <PrivacyNotice />}
        <GradientButton type="submit" size="lg" disabled={submitting} className="h-12 w-full text-base sm:w-auto sm:min-w-40">
          {submitting ? (
            <Loader2 className="size-5 animate-spin" aria-hidden="true" />
          ) : (
            <Send className="size-5" aria-hidden="true" />
          )}
          {submitting ? 'Sending…' : isPreview ? 'Check answers' : 'Submit'}
        </GradientButton>
      </div>
    </form>
  )
}
