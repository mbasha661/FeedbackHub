import { useId, useState, type ReactNode } from 'react'
import { AlertCircle, Check, Copy, Loader2, Star, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useDebouncedCallback } from '@/hooks/useDebouncedCallback'
import { useAddQuestion, useDeleteQuestion, useUpdateQuestion, type QuestionInput } from '@/hooks/useForms'
import { cn } from '@/lib/utils'
import type { Question, QuestionType } from '@/types/api'
import { OptionsEditor } from './OptionsEditor'
import { QuestionTypeSelect } from './QuestionTypeSelect'
import {
  AUTOSAVE_DELAY_MS,
  MAX_HELP_TEXT_LENGTH,
  MAX_LABEL_LENGTH,
  MAX_QUESTIONS,
  getQuestionTypeMeta,
  isChoiceType,
  optionsForType,
  toQuestionInput,
  validateLabel,
  validateOptions,
} from './questionMeta'

interface QuestionEditorProps {
  formId: string
  token: string
  question: Question
  index: number
  totalQuestions: number
  /** Drag handle rendered in the header (from the sortable list) */
  dragHandle?: ReactNode
}

function toDraft(question: Question): QuestionInput {
  return {
    type: question.type,
    label: question.label,
    helpText: question.helpText,
    required: question.required,
    options: [...question.options],
  }
}

function isDraftValid(draft: QuestionInput): boolean {
  if (validateLabel(draft.label)) return false
  if ((draft.helpText ?? '').trim().length > MAX_HELP_TEXT_LENGTH) return false
  if (isChoiceType(draft.type) && !validateOptions(draft.options).valid) return false
  return true
}

function SaveStatus({ state, onRetry }: { state: 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'error'; onRetry: () => void }) {
  if (state === 'idle') return null
  const base = 'flex items-center gap-1 text-xs'
  switch (state) {
    case 'pending':
    case 'saving':
      return (
        <span className={cn(base, 'text-muted-foreground')} role="status">
          <Loader2 className="size-3 animate-spin" aria-hidden="true" />
          Saving…
        </span>
      )
    case 'saved':
      return (
        <span className={cn(base, 'text-emerald-600 dark:text-emerald-400')} role="status">
          <Check className="size-3" aria-hidden="true" />
          Saved
        </span>
      )
    case 'invalid':
      return (
        <span className={cn(base, 'text-amber-600 dark:text-amber-400')} role="status">
          <AlertCircle className="size-3" aria-hidden="true" />
          Fix the errors to save
        </span>
      )
    case 'error':
      return (
        <span className={cn(base, 'text-destructive')} role="status">
          <AlertCircle className="size-3" aria-hidden="true" />
          Not saved
          <Button type="button" variant="link" size="xs" className="h-auto p-0 text-xs" onClick={onRetry}>
            Retry
          </Button>
        </span>
      )
  }
}

function AnswerPreview({ type }: { type: QuestionType }) {
  if (type === 'rating') {
    return (
      <div className="flex items-center gap-1 text-muted-foreground/60" aria-hidden="true">
        {Array.from({ length: 5 }, (_, i) => (
          <Star key={i} className="size-5" />
        ))}
        <span className="ml-2 text-xs text-muted-foreground">1 to 5 stars</span>
      </div>
    )
  }
  if (type === 'yes_no') {
    return (
      <div className="flex gap-2" aria-hidden="true">
        <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground">Yes</span>
        <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground">No</span>
      </div>
    )
  }
  if (type === 'short_text' || type === 'long_text') {
    return (
      <div
        aria-hidden="true"
        className={cn(
          'rounded-md border border-dashed bg-muted/30 px-3 text-xs text-muted-foreground',
          type === 'long_text' ? 'h-16 py-2' : 'flex h-8 items-center',
        )}
      >
        {type === 'long_text' ? 'Long answer text (scored by AI sentiment)' : 'Short answer text'}
      </div>
    )
  }
  return null
}

/** Inline editor for one question. Edits autosave after a short pause (600 ms). */
export function QuestionEditor({ formId, token, question, index, totalQuestions, dragHandle }: QuestionEditorProps) {
  const ids = useId()
  const [draft, setDraft] = useState<QuestionInput>(() => toDraft(question))
  const [touched, setTouched] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const updateQuestion = useUpdateQuestion(formId, token)
  const deleteQuestion = useDeleteQuestion(formId, token)
  const addQuestion = useAddQuestion(formId, token)

  const save = (next: QuestionInput) => {
    setWaiting(false)
    updateQuestion.mutate({ questionId: question.id, data: toQuestionInput(next) })
  }
  const debouncedSave = useDebouncedCallback(save, AUTOSAVE_DELAY_MS)

  const applyDraft = (next: QuestionInput, immediate = false) => {
    setDraft(next)
    setTouched(true)
    if (!isDraftValid(next)) {
      debouncedSave.cancel()
      setWaiting(false)
      return
    }
    setWaiting(true)
    debouncedSave.schedule(next)
    if (immediate) debouncedSave.flush()
  }

  const handleTypeChange = (type: QuestionType) => {
    applyDraft({ ...draft, type, options: optionsForType(type, draft.options) }, true)
  }

  const handleDelete = () => {
    debouncedSave.cancel()
    deleteQuestion.mutate(question.id)
  }

  const handleDuplicate = () => {
    addQuestion.mutate(toQuestionInput({ ...draft, label: `${draft.label.trim()} (copy)`.slice(0, MAX_LABEL_LENGTH) }))
  }

  const labelError = touched ? validateLabel(draft.label) : null
  const helpTextTooLong = (draft.helpText ?? '').trim().length > MAX_HELP_TEXT_LENGTH
  const valid = isDraftValid(draft)

  let saveState: 'idle' | 'pending' | 'saving' | 'saved' | 'invalid' | 'error' = 'idle'
  if (touched && !valid) saveState = 'invalid'
  else if (waiting) saveState = 'pending'
  else if (updateQuestion.isPending) saveState = 'saving'
  else if (updateQuestion.isError) saveState = 'error'
  else if (updateQuestion.isSuccess) saveState = 'saved'

  const meta = getQuestionTypeMeta(draft.type)
  const TypeIcon = meta.icon
  const labelId = `${ids}-label`
  const helpId = `${ids}-help`
  const typeId = `${ids}-type`
  const requiredId = `${ids}-required`
  const displayLabel = draft.label.trim() || 'Untitled question'

  return (
    <article
      aria-label={`Question ${index + 1}: ${displayLabel}`}
      className="group/question rounded-xl border bg-card shadow-sm transition-shadow focus-within:shadow-md hover:shadow-md"
    >
      <header className="flex items-center gap-2 border-b px-3 py-2 sm:px-4">
        {dragHandle}
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-accent text-xs font-semibold text-accent-foreground">
          {index + 1}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
          <TypeIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span className="truncate">{meta.label}</span>
          {draft.required && <span className="font-medium text-destructive">· Required</span>}
        </span>
        <span className="ml-auto flex items-center gap-1">
          <SaveStatus state={saveState} onRetry={() => save(draft)} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleDuplicate}
                disabled={!valid || addQuestion.isPending || totalQuestions >= MAX_QUESTIONS}
                aria-label={`Duplicate question ${index + 1}`}
              >
                {addQuestion.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Copy aria-hidden="true" />}
              </Button>
            </TooltipTrigger>
            <TooltipContent>Duplicate</TooltipContent>
          </Tooltip>
          <AlertDialog>
            <Tooltip>
              <TooltipTrigger asChild>
                <AlertDialogTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Delete question ${index + 1}`}
                    disabled={deleteQuestion.isPending}
                  >
                    <Trash2 aria-hidden="true" />
                  </Button>
                </AlertDialogTrigger>
              </TooltipTrigger>
              <TooltipContent>Delete</TooltipContent>
            </Tooltip>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete this question?</AlertDialogTitle>
                <AlertDialogDescription>
                  "{displayLabel}" will be removed from the form. If it already has answers, they stay in the CSV
                  export but disappear from insights.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction variant="destructive" onClick={handleDelete}>
                  Delete question
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </span>
      </header>

      <div className="space-y-4 p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
          <div className="space-y-1.5">
            <Label htmlFor={labelId}>Question</Label>
            <Input
              id={labelId}
              value={draft.label}
              maxLength={MAX_LABEL_LENGTH}
              placeholder="What would you like to ask?"
              onChange={(event) => applyDraft({ ...draft, label: event.target.value })}
              aria-invalid={labelError ? true : undefined}
              aria-describedby={labelError ? `${labelId}-error` : undefined}
              className="font-medium"
            />
            {labelError && (
              <p id={`${labelId}-error`} className="text-xs text-destructive">
                {labelError}
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={typeId}>Type</Label>
            <QuestionTypeSelect id={typeId} value={draft.type} onChange={handleTypeChange} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor={helpId}>
            Help text <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Input
            id={helpId}
            value={draft.helpText ?? ''}
            maxLength={MAX_HELP_TEXT_LENGTH}
            placeholder="Extra guidance shown under the question"
            onChange={(event) => applyDraft({ ...draft, helpText: event.target.value })}
            aria-invalid={helpTextTooLong ? true : undefined}
          />
        </div>

        {isChoiceType(draft.type) ? (
          <OptionsEditor
            idPrefix={ids}
            options={draft.options}
            multiple={draft.type === 'checkboxes'}
            onChange={(options) => applyDraft({ ...draft, options })}
          />
        ) : (
          <AnswerPreview type={draft.type} />
        )}

        <div className="flex items-center justify-between gap-3 border-t pt-4">
          <Label htmlFor={requiredId} className="cursor-pointer font-normal">
            Required
            <span className="sr-only"> for question {index + 1}</span>
          </Label>
          <Switch
            id={requiredId}
            checked={draft.required}
            onCheckedChange={(required) => applyDraft({ ...draft, required }, true)}
          />
        </div>
      </div>
    </article>
  )
}
