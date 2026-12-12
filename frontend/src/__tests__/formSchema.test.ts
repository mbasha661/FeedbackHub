import { describe, expect, it } from 'vitest'
import { HONEYPOT_FIELD, buildDefaultValues, serverErrorsByQuestion } from '@/components/public-form/formSchema'

describe('serverErrorsByQuestion', () => {
  it('maps only loc ["answers", <questionId>] for known questions', () => {
    const mapped = serverErrorsByQuestion(
      {
        'answers.12': 'Too long',
        'answers.99': 'Unknown question',
        'answers.12.value': 'Nested',
        'answers.0.questionId': 'Bad index',
        website: 'nope',
        answers: 'Whole list',
      },
      [12, 13],
    )
    expect(mapped).toEqual({ 12: 'Too long' })
  })

  it('returns nothing when no key matches, so callers show a general error', () => {
    expect(serverErrorsByQuestion({ 'answers.0.value': 'x' }, [1])).toEqual({})
  })
})

describe('honeypot', () => {
  it('uses a non-semantic field name', () => {
    expect(HONEYPOT_FIELD).toBe('fh_hp_field')
    expect(buildDefaultValues([])).toEqual({ fh_hp_field: '' })
  })
})
