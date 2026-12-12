import { screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import InsightsPage from '@/pages/InsightsPage'
import type { Insights } from '@/types/api'
import { installDomPolyfills, makeForm, mockApi, question, renderManagePage } from './helpers/pageTestUtils'

const form = makeForm({
  status: 'published',
  responseCount: 3,
  questions: [
    question({ id: 1, type: 'multiple_choice', label: 'Visit type', options: ['Dine-in', 'Takeaway'], position: 0 }),
    question({ id: 2, type: 'rating', label: 'Overall rating', position: 1 }),
    question({ id: 3, type: 'long_text', label: 'Comments', position: 2 }),
  ],
})

function days<T>(make: (date: string) => T): T[] {
  return Array.from({ length: 30 }, (_, i) => make(`2026-11-${String(i + 1).padStart(2, '0')}`))
}

function insights(overrides: Partial<Insights> = {}, sentimentEnabled = true): Insights {
  return {
    totalResponses: 3,
    firstResponseAt: '2026-11-28T10:00:00Z',
    lastResponseAt: '2026-11-30T10:00:00Z',
    daily: days((date) => ({ date, count: date.endsWith('30') ? 3 : 0 })),
    questions: [
      {
        questionId: 1,
        type: 'multiple_choice',
        answered: 3,
        options: [
          { option: 'Dine-in', count: 2, percent: 66.7 },
          { option: 'Takeaway', count: 1, percent: 33.3 },
        ],
      },
      {
        questionId: 2,
        type: 'rating',
        answered: 3,
        average: 3.67,
        distribution: [
          { rating: 1, count: 0 },
          { rating: 2, count: 1 },
          { rating: 3, count: 0 },
          { rating: 4, count: 1 },
          { rating: 5, count: 1 },
        ],
      },
      {
        questionId: 3,
        type: 'long_text',
        answered: 1,
        sentimentCounts: { positive: 1, neutral: 0, negative: 0 },
        latest: [
          { responseId: 'r1', value: 'Lovely coffee', submittedAt: '2026-11-30T10:00:00Z', sentiment: 'positive', sentimentScore: 0.9 },
        ],
      },
    ],
    sentiment: {
      enabled: sentimentEnabled,
      analyzed: 1,
      pending: 0,
      failed: 0,
      counts: { positive: 1, neutral: 0, negative: 0 },
      averageScore: 0.9,
      daily: days((date) => ({ date, positive: date.endsWith('30') ? 1 : 0, neutral: 0, negative: 0 })),
    },
    ...overrides,
  }
}

beforeAll(installDomPolyfills)
afterEach(() => {
  vi.unstubAllGlobals()
  installDomPolyfills()
})

describe('InsightsPage', () => {
  it('renders charts and per-question cards when there is data', async () => {
    const { calls } = mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/insights': { body: insights() },
      'GET /forms/f1/ai-summary': { status: 404, body: { detail: 'No AI summary has been generated yet' } },
    })
    renderManagePage(<InsightsPage />, { child: 'insights' })

    expect(await screen.findByText('Responses per day')).toBeInTheDocument()
    expect(screen.getByText('Sentiment of written answers')).toBeInTheDocument()
    expect(screen.getByText('Sentiment per day')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /line chart/i })).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /donut chart/i })).toBeInTheDocument()

    expect(screen.getByText('Visit type')).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Answers per option' })).toHaveTextContent('Dine-in')
    expect(screen.getByLabelText('Average rating 3.7 out of 5')).toBeInTheDocument()
    expect(screen.getByText('Lovely coffee')).toBeInTheDocument()
    expect(screen.queryByText(/sentiment analysis is off/i)).not.toBeInTheDocument()
    expect(await screen.findByRole('button', { name: /generate summary/i })).toBeInTheDocument()
    expect(calls.every((c) => c.headers.get('X-Manage-Token') === 'tok-123')).toBe(true)
  })

  it('shows the empty state when there are no responses', async () => {
    mockApi({
      'GET /forms/f1': { body: { ...form, responseCount: 0 } },
      'GET /forms/f1/insights': {
        body: insights({ totalResponses: 0, firstResponseAt: null, lastResponseAt: null, questions: [] }),
      },
    })
    renderManagePage(<InsightsPage />, { child: 'insights' })
    expect(await screen.findByRole('heading', { name: 'No responses yet' })).toBeInTheDocument()
    expect(screen.queryByText('Responses per day')).not.toBeInTheDocument()
  })

  it('shows the "analysis off" notice and hides sentiment charts when AI is disabled', async () => {
    mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/insights': { body: insights({}, false) },
      'GET /forms/f1/ai-summary': { status: 404, body: { detail: 'none' } },
    })
    renderManagePage(<InsightsPage />, { child: 'insights' })
    expect(await screen.findByText(/AI sentiment analysis is off/i)).toBeInTheDocument()
    expect(screen.getByText('Responses per day')).toBeInTheDocument()
    expect(screen.queryByText('Sentiment of written answers')).not.toBeInTheDocument()
    expect(screen.queryByText('Sentiment per day')).not.toBeInTheDocument()
  })

  it('shows an error card when insights fail to load', async () => {
    mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/insights': { status: 500, body: { detail: 'boom' } },
    })
    renderManagePage(<InsightsPage />, { child: 'insights' })
    expect(await screen.findByText('Could not load insights')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument()
  })
})
