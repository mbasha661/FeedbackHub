import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { FormRenderer } from '@/components/public-form/FormRenderer'
import type { PublicForm, Question } from '@/types/api'

function q(partial: Partial<Question> & Pick<Question, 'id' | 'type' | 'label'>): Question {
  return { helpText: null, required: false, options: [], position: partial.id, ...partial }
}

function makeForm(questions: Question[]): PublicForm {
  return {
    slug: 'abc123',
    title: 'Tell us how we did',
    description: 'Takes one minute.',
    status: 'published',
    thankYouMessage: 'Thanks!',
    questions,
  }
}

beforeAll(() => {
  // jsdom has no ResizeObserver; Radix checkbox/radio measure their size with it.
  if (!('ResizeObserver' in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('FormRenderer', () => {
  it('blocks submit and shows accessible errors for empty required questions', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <FormRenderer
        mode="live"
        onSubmit={onSubmit}
        form={makeForm([
          q({ id: 1, type: 'short_text', label: 'Your name', required: true }),
          q({ id: 2, type: 'rating', label: 'Overall rating', required: true }),
          q({ id: 3, type: 'long_text', label: 'Anything else?' }),
        ])}
      />,
    )

    await user.click(screen.getByRole('button', { name: /submit/i }))

    expect(await screen.findByText('This question is required.')).toBeInTheDocument()
    expect(screen.getByText('Please pick a rating.')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    const name = screen.getByRole('textbox', { name: /your name/i })
    expect(name).toHaveAttribute('aria-invalid', 'true')
    expect(name).toHaveAccessibleDescription('This question is required.')
    // Focus moves to the first invalid question
    expect(name).toHaveFocus()

    // Optional question isn't flagged
    expect(screen.getByRole('textbox', { name: /anything else/i })).not.toHaveAttribute('aria-invalid')
  })

  it('submits trimmed answers and leaves out empty optional ones', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <FormRenderer
        mode="live"
        onSubmit={onSubmit}
        form={makeForm([
          q({ id: 1, type: 'short_text', label: 'Your name', required: true }),
          q({ id: 2, type: 'checkboxes', label: 'What did you try?', options: ['Coffee', 'Cake', 'Tea'] }),
          q({ id: 3, type: 'yes_no', label: 'Would you come back?' }),
          q({ id: 4, type: 'long_text', label: 'Anything else?' }),
        ])}
      />,
    )

    await user.type(screen.getByRole('textbox', { name: /your name/i }), '  Ada  ')
    await user.click(screen.getByRole('checkbox', { name: 'Tea' }))
    await user.click(screen.getByRole('checkbox', { name: 'Coffee' }))
    await user.click(screen.getByRole('radio', { name: 'Yes' }))
    await user.click(screen.getByRole('button', { name: /submit/i }))

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual([
      { questionId: 1, value: 'Ada' },
      { questionId: 2, value: ['Coffee', 'Tea'] },
      { questionId: 3, value: 'yes' },
    ])
  })

  it('flags long text over 5,000 characters', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <FormRenderer
        mode="live"
        onSubmit={onSubmit}
        form={makeForm([q({ id: 1, type: 'long_text', label: 'Tell us more' })])}
      />,
    )
    const box = screen.getByRole('textbox', { name: /tell us more/i })
    await user.click(box)
    await user.paste('x'.repeat(5001))
    expect(screen.getByText(/5,001 \/ 5,000/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /submit/i }))
    expect(await screen.findByText(/under 5,000 characters/)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('rating stars work with the keyboard (radiogroup semantics)', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    render(
      <FormRenderer
        mode="live"
        onSubmit={onSubmit}
        form={makeForm([q({ id: 7, type: 'rating', label: 'Rate us', required: true })])}
      />,
    )

    const group = screen.getByRole('radiogroup', { name: /rate us/i })
    const stars = screen.getAllByRole('radio')
    expect(stars).toHaveLength(5)
    expect(group).toContainElement(stars[0])

    // Only one star is in the tab order
    await user.tab()
    expect(stars[0]).toHaveFocus()
    expect(stars.filter((s) => s.tabIndex === 0)).toHaveLength(1)

    await user.keyboard('{ArrowRight}')
    expect(stars[1]).toHaveAttribute('aria-checked', 'true')
    expect(stars[1]).toHaveFocus()

    await user.keyboard('{End}')
    expect(stars[4]).toHaveAttribute('aria-checked', 'true')

    await user.keyboard('{ArrowLeft}')
    expect(stars[3]).toHaveAttribute('aria-checked', 'true')
    expect(stars[4]).toHaveAttribute('aria-checked', 'false')

    await user.keyboard('3')
    expect(stars[2]).toHaveAttribute('aria-checked', 'true')

    await user.click(screen.getByRole('button', { name: /submit/i }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual([{ questionId: 7, value: 3 }])
  })

  it('renders a honeypot that people and assistive tech never see', () => {
    render(<FormRenderer mode="live" form={makeForm([q({ id: 1, type: 'short_text', label: 'Name' })])} />)

    expect(screen.queryByRole('textbox', { name: /website/i })).not.toBeInTheDocument()
    const honeypot = document.querySelector<HTMLInputElement>('input[name="fh_hp_field"]')
    expect(honeypot).not.toBeNull()
    expect(honeypot).toHaveAttribute('tabindex', '-1')
    expect(honeypot).toHaveAttribute('autocomplete', 'new-password')
    expect(honeypot?.closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('preview mode shows a banner, validates, and never calls onSubmit or the network', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(
      <FormRenderer
        mode="preview"
        onSubmit={onSubmit}
        form={makeForm([q({ id: 1, type: 'yes_no', label: 'Happy?', required: true })])}
      />,
    )

    expect(screen.getByRole('note')).toHaveTextContent(/preview, responses aren.t saved/i)

    await user.click(screen.getByRole('button', { name: /check answers/i }))
    expect(await screen.findByText('Please answer yes or no.')).toBeInTheDocument()

    await user.click(screen.getByRole('radio', { name: 'No' }))
    await user.click(screen.getByRole('button', { name: /check answers/i }))
    expect(await screen.findByRole('status')).toHaveTextContent(/nothing was saved/i)

    expect(onSubmit).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('shows server-side errors on the matching question', async () => {
    render(
      <FormRenderer
        mode="live"
        serverErrors={{ 2: 'Option is not valid' }}
        form={makeForm([
          q({ id: 1, type: 'short_text', label: 'Name' }),
          q({ id: 2, type: 'multiple_choice', label: 'Pick one', options: ['A', 'B'] }),
        ])}
      />,
    )
    expect(await screen.findByText('Option is not valid')).toBeInTheDocument()
    expect(screen.getByRole('radiogroup', { name: /pick one/i })).toHaveAccessibleDescription('Option is not valid')
  })
})
