import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import ResponsesPage from '@/pages/ResponsesPage'
import type { Page, ResponseItem } from '@/types/api'
import { installDomPolyfills, makeForm, mockApi, question, renderManagePage } from './helpers/pageTestUtils'

const form = makeForm({
  status: 'published',
  responseCount: 2,
  questions: [
    question({ id: 1, type: 'long_text', label: 'Comments', position: 0 }),
    question({ id: 2, type: 'rating', label: 'Overall', position: 1 }),
  ],
})

function item(id: string, partial: Partial<ResponseItem>): ResponseItem {
  return { id, submittedAt: '2026-12-10T09:30:00Z', overallSentiment: null, answers: [], ...partial }
}

function page(items: ResponseItem[]): Page<ResponseItem> {
  return { items, total: items.length, page: 1, pageSize: 20 }
}

const doneRows = [
  item('r1', {
    overallSentiment: 'positive',
    answers: [
      { questionId: 1, value: 'Lovely coffee', sentiment: 'positive', sentimentScore: 0.9, sentimentStatus: 'done' },
      { questionId: 2, value: 5, sentiment: null, sentimentScore: null, sentimentStatus: null },
    ],
  }),
  item('r2', {
    overallSentiment: 'negative',
    answers: [{ questionId: 1, value: 'Cold food', sentiment: 'negative', sentimentScore: -0.7, sentimentStatus: 'done' }],
  }),
]

beforeAll(installDomPolyfills)
afterEach(() => {
  vi.unstubAllGlobals()
  installDomPolyfills()
})

describe('ResponsesPage', () => {
  it('renders one row per response with sentiment badges and no retry button when all done', async () => {
    const { calls } = mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/responses': { body: page(doneRows) },
    })
    renderManagePage(<ResponsesPage />, { child: 'responses' })

    expect(await screen.findByText('Lovely coffee')).toBeInTheDocument()
    expect(screen.getByText('Cold food')).toBeInTheDocument()
    const table = screen.getByRole('table')
    const rows = within(table).getAllByRole('row')
    expect(rows).toHaveLength(3) // header + 2
    expect(within(table).getByRole('columnheader', { name: 'Comments' })).toBeInTheDocument()
    expect(screen.getByLabelText('Sentiment: Positive')).toBeInTheDocument()
    expect(screen.getByLabelText('Sentiment: Negative')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /retry analysis/i })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export csv/i })).toBeEnabled()

    const list = calls.find((c) => c.path === '/forms/f1/responses')
    expect(list?.headers.get('X-Manage-Token')).toBe('tok-123')
    expect(list?.url.searchParams.get('pageSize')).toBe('20')
    // token is stripped from the address bar after load
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/manage\/f1\/responses$/))
  })

  it.each([
    ['pending', 'Analyzing…'],
    ['failed', 'Analysis failed'],
  ] as const)('shows the retry button when an answer is %s', async (status, label) => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/responses': {
        body: page([
          item('r3', {
            answers: [{ questionId: 1, value: 'Hmm', sentiment: null, sentimentScore: null, sentimentStatus: status }],
          }),
        ]),
      },
      'POST /forms/f1/sentiment/retry': { status: 202, body: { queued: 1 } },
    })
    renderManagePage(<ResponsesPage />, { child: 'responses' })

    expect(await screen.findByText(label)).toBeInTheDocument()
    const retry = screen.getByRole('button', { name: /retry analysis/i })
    await user.click(retry)
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/forms/f1/sentiment/retry')).toBe(true))
    if (status === 'pending') {
      expect(screen.getByRole('status')).toHaveTextContent(/still being analyzed/i)
    }
  })

  it('shows the empty state and disables export when there are no responses', async () => {
    mockApi({
      'GET /forms/f1': { body: { ...form, responseCount: 0 } },
      'GET /forms/f1/responses': { body: page([]) },
    })
    renderManagePage(<ResponsesPage />, { child: 'responses' })
    expect(await screen.findByText(/0 responses/)).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: /export csv/i })).toBeDisabled()
  })

  it('shows an error with retry when the list fails', async () => {
    mockApi({
      'GET /forms/f1': { body: form },
      'GET /forms/f1/responses': { status: 403, body: { detail: 'Invalid manage token' } },
    })
    renderManagePage(<ResponsesPage />, { child: 'responses' })
    expect(await screen.findByText(/couldn.t load responses/i)).toBeInTheDocument()
    expect(screen.getByText('This link does not grant access to this form.')).toBeInTheDocument()
  })
})
