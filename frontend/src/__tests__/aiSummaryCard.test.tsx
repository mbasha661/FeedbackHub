import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AiSummaryCard } from '@/components/insights/AiSummaryCard'
import { ApiRequestError, api } from '@/services/api'
import type { AiSummary } from '@/types'

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>()
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn() } }
})

const summary: AiSummary = {
  summary: 'Guests love the coffee but find the wait long.',
  themes: [
    { theme: 'Coffee quality', sentiment: 'positive', mentions: 7 },
    { theme: 'Wait time', sentiment: 'negative', mentions: 4 },
  ],
  responseCount: 12,
  model: 'gpt-4o-mini',
  generatedAt: new Date().toISOString(),
  stale: true,
}

function renderCard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AiSummaryCard formId="f1" manageToken="tok" />
    </QueryClientProvider>,
  )
}

describe('AiSummaryCard', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
    vi.mocked(api.post).mockReset()
  })

  it('treats 404 as "no summary yet" and shows a 409 message on generate', async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiRequestError(404, 'Not found', 'Not found'))
    vi.mocked(api.post).mockRejectedValue(new ApiRequestError(409, 'Too few', 'Too few'))
    renderCard()
    await userEvent.click(await screen.findByRole('button', { name: /generate summary/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Need at least 3 written answers')
    expect(api.post).toHaveBeenCalledWith('/forms/f1/ai-summary', undefined, { manageToken: 'tok' })
  })

  it('shows "AI is not configured" on 503 and disables the button', async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiRequestError(404, null, 'Not found'))
    vi.mocked(api.post).mockRejectedValue(new ApiRequestError(503, 'AI features are not configured', 'x'))
    renderCard()
    const button = await screen.findByRole('button', { name: /generate summary/i })
    await userEvent.click(button)
    expect(await screen.findByText('AI is not configured on this server.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /generate summary/i })).toBeDisabled()
  })

  it('shows a retryable message on 502 and retries', async () => {
    vi.mocked(api.get).mockRejectedValue(new ApiRequestError(404, null, 'Not found'))
    vi.mocked(api.post)
      .mockRejectedValueOnce(new ApiRequestError(502, 'AI summary generation failed', 'x'))
      .mockResolvedValueOnce({ ...summary, stale: false })
    renderCard()
    await userEvent.click(await screen.findByRole('button', { name: /generate summary/i }))
    expect(await screen.findByRole('alert')).toHaveTextContent(/generation failed/i)
    await userEvent.click(screen.getByRole('button', { name: /try again/i }))
    expect(await screen.findByText(summary.summary)).toBeInTheDocument()
    expect(api.post).toHaveBeenCalledTimes(2)
  })

  it('renders summary, theme chips with counts and the stale hint', async () => {
    vi.mocked(api.get).mockResolvedValue(summary)
    renderCard()
    expect(await screen.findByText(summary.summary)).toBeInTheDocument()
    const themes = screen.getByRole('list', { name: /themes/i })
    expect(themes).toHaveTextContent('Coffee quality')
    expect(themes).toHaveTextContent('7')
    expect(themes).toHaveTextContent(/negative/)
    expect(screen.getByText(/new responses since this summary/i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^refresh$/i })).toBeEnabled()
  })
})
