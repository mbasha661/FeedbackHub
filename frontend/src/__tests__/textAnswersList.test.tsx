import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { TextAnswersList } from '@/components/insights/TextAnswersList'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { QuestionInsight } from '@/types'

type TextInsight = Extract<QuestionInsight, { type: 'short_text' | 'long_text' }>

const now = new Date().toISOString()
const insight: TextInsight = {
  questionId: 1,
  type: 'long_text',
  answered: 3,
  sentimentCounts: { positive: 1, neutral: 1, negative: 1 },
  latest: [
    { responseId: 'a', value: 'Loved the coffee', submittedAt: now, sentiment: 'positive', sentimentScore: 0.9 },
    { responseId: 'b', value: 'It was fine', submittedAt: now, sentiment: 'neutral', sentimentScore: 0 },
    { responseId: 'c', value: '<b>Cold food</b>', submittedAt: now, sentiment: 'negative', sentimentScore: -0.8 },
  ],
}

function renderList(sentimentEnabled = true) {
  return render(
    <TooltipProvider>
      <TextAnswersList insight={insight} sentimentEnabled={sentimentEnabled} />
    </TooltipProvider>,
  )
}

describe('TextAnswersList', () => {
  it('filters answers by sentiment', async () => {
    renderList()
    const list = () => screen.getByRole('list', { name: /written answers/i })
    expect(within(list()).getAllByRole('listitem')).toHaveLength(3)

    await userEvent.click(screen.getByRole('button', { name: /negative/i }))
    expect(screen.getByRole('button', { name: /negative/i })).toHaveAttribute('aria-pressed', 'true')
    expect(within(list()).getAllByRole('listitem')).toHaveLength(1)
    expect(within(list()).getByText('<b>Cold food</b>')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^positive/i }))
    expect(within(list()).getByText('Loved the coffee')).toBeInTheDocument()
    expect(within(list()).queryByText('It was fine')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^all/i }))
    expect(within(list()).getAllByRole('listitem')).toHaveLength(3)
  })

  it('renders answers as plain text, never HTML', () => {
    const { container } = renderList()
    expect(screen.getByText('<b>Cold food</b>')).toBeInTheDocument()
    expect(container.querySelector('b')).toBeNull()
  })

  it('hides filters and badges when sentiment is disabled', () => {
    renderList(false)
    expect(screen.queryByRole('group', { name: /filter/i })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/sentiment: positive/i)).not.toBeInTheDocument()
    expect(screen.getByText('Loved the coffee')).toBeInTheDocument()
  })
})
