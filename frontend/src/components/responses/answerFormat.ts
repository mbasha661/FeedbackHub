import type { AnswerValue, Question, ResponseItem } from '@/types/api'

export type ResponseAnswer = ResponseItem['answers'][number]

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function formatSubmittedAt(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTime.format(date)
}

/** Plain-text rendering of an answer (for table cells and screen readers). */
export function answerToText(value: AnswerValue | undefined, type?: Question['type']): string {
  if (value === undefined || value === null) return ''
  if (Array.isArray(value)) return value.join(', ')
  if (typeof value === 'number') return type === 'rating' ? `${value}/5` : String(value)
  if (type === 'yes_no') return value === 'yes' ? 'Yes' : value === 'no' ? 'No' : value
  return value
}

export function truncate(text: string, max = 80): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

export function answerFor(response: ResponseItem, questionId: number): ResponseAnswer | undefined {
  return response.answers.find((a) => a.questionId === questionId)
}

export function isTextQuestion(type: Question['type'] | undefined): boolean {
  return type === 'short_text' || type === 'long_text'
}
