import { z } from 'zod'
import type { FieldError, FieldErrors, Resolver } from 'react-hook-form'
import type { Question, SubmitResponse } from '@/types/api'

/** Max lengths enforced by the backend (response_service.validate_answers). */
export const SHORT_TEXT_MAX = 500
export const LONG_TEXT_MAX = 5000

export const REQUIRED_MESSAGE = 'This question is required.'

/** Non-semantic honeypot field name, so browsers/password managers don't autofill it. Sent to the API as `website`. */
export const HONEYPOT_FIELD = 'fh_hp_field'

/** One form value per question (keyed by `fieldName(id)`) plus the honeypot. */
export type FieldValue = string | string[] | number | null
export type FormValues = Record<string, FieldValue> & { [HONEYPOT_FIELD]: string }

/** react-hook-form field name for a question (no dots: RHF would treat them as nesting). */
export function fieldName(questionId: number): string {
  return `q_${questionId}`
}

export function defaultValueFor(question: Question): FieldValue {
  switch (question.type) {
    case 'checkboxes':
      return []
    case 'rating':
      return null
    default:
      return ''
  }
}

export function buildDefaultValues(questions: Question[]): FormValues {
  const values: FormValues = { [HONEYPOT_FIELD]: '' }
  for (const q of questions) values[fieldName(q.id)] = defaultValueFor(q)
  return values
}

function textSchema(required: boolean, max: number): z.ZodType {
  return z
    .string()
    .refine((v) => !required || v.trim().length > 0, { message: REQUIRED_MESSAGE, abort: true })
    .refine((v) => v.length <= max, { message: `Please keep this under ${max.toLocaleString()} characters.` })
}

/** zod schema for a single question's value. */
export function questionSchema(question: Question): z.ZodType {
  const { required, options } = question
  switch (question.type) {
    case 'short_text':
      return textSchema(required, SHORT_TEXT_MAX)
    case 'long_text':
      return textSchema(required, LONG_TEXT_MAX)
    case 'multiple_choice':
      return z
        .string()
        .refine((v) => !required || v !== '', { message: 'Please choose an option.', abort: true })
        .refine((v) => v === '' || options.includes(v), { message: 'Please choose one of the listed options.' })
    case 'checkboxes':
      return z
        .array(z.string())
        .refine((v) => !required || v.length > 0, { message: 'Please select at least one option.', abort: true })
        .refine((v) => v.every((item) => options.includes(item)), {
          message: 'Please choose from the listed options.',
        })
        .refine((v) => new Set(v).size === v.length, { message: 'Each option can only be selected once.' })
    case 'rating':
      return z
        .number()
        .int()
        .min(1, { message: 'Pick a rating from 1 to 5.' })
        .max(5, { message: 'Pick a rating from 1 to 5.' })
        .nullable()
        .refine((v) => !required || v !== null, { message: 'Please pick a rating.' })
    case 'yes_no':
      return z
        .enum(['yes', 'no', ''])
        .refine((v) => !required || v !== '', { message: 'Please answer yes or no.' })
  }
}

/** zod object schema for the whole form, built from its questions. */
export function buildFormSchema(questions: Question[]): z.ZodType {
  const shape: Record<string, z.ZodType> = { [HONEYPOT_FIELD]: z.string() }
  for (const q of questions) shape[fieldName(q.id)] = questionSchema(q)
  return z.object(shape)
}

/** react-hook-form resolver backed by the dynamic zod schema. */
export function createResolver(schema: z.ZodType): Resolver<FormValues> {
  return async (values) => {
    const result = await schema.safeParseAsync(values)
    if (result.success) return { values, errors: {} }
    const errors: Record<string, FieldError> = {}
    for (const issue of result.error.issues) {
      const key = String(issue.path[0] ?? 'root')
      if (!errors[key]) errors[key] = { type: issue.code, message: issue.message }
    }
    return { values: {}, errors: errors as FieldErrors<FormValues> }
  }
}

/** Convert form values to the API payload; empty optional answers are left out. */
export function toAnswers(questions: Question[], values: FormValues): SubmitResponse['answers'] {
  const answers: SubmitResponse['answers'] = []
  for (const q of questions) {
    const raw = values[fieldName(q.id)]
    if (raw === null || raw === undefined) continue
    if (typeof raw === 'string') {
      const text = q.type === 'short_text' || q.type === 'long_text' ? raw.trim() : raw
      if (text === '') continue
      answers.push({ questionId: q.id, value: text })
    } else if (Array.isArray(raw)) {
      if (raw.length === 0) continue
      answers.push({ questionId: q.id, value: raw })
    } else {
      answers.push({ questionId: q.id, value: raw })
    }
  }
  return answers
}

/**
 * Map `ApiRequestError.fieldErrors` to `{ questionId: message }`. Only keys that are exactly
 * `answers.<questionId>` (loc `["answers", <id>]`) for a known question are mapped; anything else
 * (e.g. `answers.0.value`, `website`) is ignored so the caller can show a general error instead.
 */
export function serverErrorsByQuestion(
  fieldErrors: Record<string, string>,
  questionIds?: Iterable<number>,
): Record<number, string> {
  const known = questionIds ? new Set(questionIds) : null
  const out: Record<number, string> = {}
  for (const [key, message] of Object.entries(fieldErrors)) {
    const match = /^answers\.(\d+)$/.exec(key)
    if (!match) continue
    const id = Number(match[1])
    if (known && !known.has(id)) continue
    out[id] = message
  }
  return out
}
