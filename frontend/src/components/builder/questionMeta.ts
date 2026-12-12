import {
  AlignLeft,
  CheckSquare,
  CircleDot,
  Star,
  TextCursorInput,
  ToggleLeft,
  type LucideIcon,
} from 'lucide-react'
import type { QuestionInput } from '@/hooks/useForms'
import type { QuestionType } from '@/types/api'

/** Debounce for autosaving builder edits. */
export const AUTOSAVE_DELAY_MS = 600
export const MAX_QUESTIONS = 50
export const MAX_LABEL_LENGTH = 500
export const MAX_HELP_TEXT_LENGTH = 500
export const MIN_OPTIONS = 2
export const MAX_OPTIONS = 20
export const MAX_OPTION_LENGTH = 200

export interface QuestionTypeMeta {
  type: QuestionType
  label: string
  description: string
  icon: LucideIcon
  defaultLabel: string
}

export const QUESTION_TYPES: readonly QuestionTypeMeta[] = [
  { type: 'rating', label: 'Rating (1-5)', description: 'Star rating from 1 to 5', icon: Star, defaultLabel: 'How would you rate us?' },
  { type: 'short_text', label: 'Short text', description: 'A single line answer', icon: TextCursorInput, defaultLabel: 'Short answer question' },
  { type: 'long_text', label: 'Long text', description: 'A paragraph, analysed by AI', icon: AlignLeft, defaultLabel: 'Tell us more' },
  { type: 'multiple_choice', label: 'Multiple choice', description: 'Pick exactly one option', icon: CircleDot, defaultLabel: 'Choose one' },
  { type: 'checkboxes', label: 'Checkboxes', description: 'Pick any number of options', icon: CheckSquare, defaultLabel: 'Select all that apply' },
  { type: 'yes_no', label: 'Yes / No', description: 'A simple yes or no', icon: ToggleLeft, defaultLabel: 'Would you recommend us?' },
]

const META_BY_TYPE = new Map(QUESTION_TYPES.map((meta) => [meta.type, meta]))

export function getQuestionTypeMeta(type: QuestionType): QuestionTypeMeta {
  return META_BY_TYPE.get(type) ?? QUESTION_TYPES[0]
}

export function isChoiceType(type: QuestionType): boolean {
  return type === 'multiple_choice' || type === 'checkboxes'
}

export const DEFAULT_OPTIONS: readonly string[] = ['Option 1', 'Option 2']

/** Body for a brand-new question of `type`. */
export function newQuestionInput(type: QuestionType): QuestionInput {
  return {
    type,
    label: getQuestionTypeMeta(type).defaultLabel,
    helpText: null,
    required: false,
    options: isChoiceType(type) ? [...DEFAULT_OPTIONS] : [],
  }
}

/** Options to keep when the type changes: choice types keep (or get default) options, others get none. */
export function optionsForType(type: QuestionType, current: string[]): string[] {
  if (!isChoiceType(type)) return []
  return current.length >= MIN_OPTIONS ? current : [...DEFAULT_OPTIONS]
}

export interface OptionsValidation {
  /** Error for the list as a whole (count), or null. */
  listError: string | null
  /** Per-option error, same length as the input, null when the option is fine. */
  optionErrors: (string | null)[]
  valid: boolean
}

/** Validate choice options: 2-20 unique, non-empty options of at most 200 characters. */
export function validateOptions(options: readonly string[]): OptionsValidation {
  const seen = new Map<string, number>()
  const optionErrors = options.map((raw, index) => {
    const value = raw.trim()
    if (!value) return 'Option cannot be empty'
    if (value.length > MAX_OPTION_LENGTH) return `Keep options under ${MAX_OPTION_LENGTH} characters`
    const key = value.toLocaleLowerCase()
    const firstIndex = seen.get(key)
    if (firstIndex !== undefined && firstIndex !== index) return 'Duplicate option'
    seen.set(key, index)
    return null
  })
  let listError: string | null = null
  if (options.length < MIN_OPTIONS) listError = `Add at least ${MIN_OPTIONS} options`
  else if (options.length > MAX_OPTIONS) listError = `Use at most ${MAX_OPTIONS} options`
  return {
    listError,
    optionErrors,
    valid: listError === null && optionErrors.every((error) => error === null),
  }
}

/** Validate a label; returns an error message or null. */
export function validateLabel(label: string): string | null {
  const value = label.trim()
  if (!value) return 'Question text is required'
  if (value.length > MAX_LABEL_LENGTH) return `Keep it under ${MAX_LABEL_LENGTH} characters`
  return null
}

/** Normalise an editor draft into the request body (trimmed strings, null for empty help text). */
export function toQuestionInput(draft: QuestionInput): QuestionInput {
  const helpText = draft.helpText?.trim() ?? ''
  return {
    type: draft.type,
    label: draft.label.trim(),
    helpText: helpText ? helpText : null,
    required: draft.required,
    options: isChoiceType(draft.type) ? draft.options.map((option) => option.trim()) : [],
  }
}

/** DOM id of a question editor in the builder. */
export function questionElementId(questionId: number): string {
  return `question-${questionId}`
}

/** Scroll a question editor into view and focus its first field (e.g. right after adding it). */
export function focusQuestion(questionId: number, attemptsLeft = 10): void {
  requestAnimationFrame(() => {
    const element = document.getElementById(questionElementId(questionId))
    if (!element) {
      // The list may not have re-rendered yet
      if (attemptsLeft > 0) focusQuestion(questionId, attemptsLeft - 1)
      return
    }
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    element.querySelector<HTMLInputElement>('input:not([type]), input[type="text"]')?.focus({ preventScroll: true })
  })
}
