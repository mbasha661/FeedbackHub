import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import PublicFormPage from '@/pages/PublicFormPage'
import type { PublicForm } from '@/types/api'
import { LocationProbe, installDomPolyfills, mockApi, newQueryClient, question } from './helpers/pageTestUtils'

const form: PublicForm = {
  slug: 'abc123',
  title: 'Cafe Luna feedback',
  description: 'Takes one minute.',
  status: 'published',
  thankYouMessage: 'Thanks a lot!',
  questions: [
    question({ id: 11, type: 'short_text', label: 'Your name', required: true }),
    question({ id: 12, type: 'long_text', label: 'Anything else?' }),
  ],
}

function renderPage() {
  return render(
    <QueryClientProvider client={newQueryClient()}>
      <MemoryRouter initialEntries={['/f/abc123']}>
        <Routes>
          <Route path="/f/:slug" element={<PublicFormPage />} />
          <Route path="/f/:slug/thanks" element={<p>thanks page</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeAll(installDomPolyfills)
afterEach(() => {
  vi.unstubAllGlobals()
  installDomPolyfills()
})

describe('PublicFormPage', () => {
  it('submits answers and navigates to the thanks page', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /public/forms/abc123': { body: form },
      'POST /public/forms/abc123/responses': { status: 201, body: { id: 'r1' } },
    })
    renderPage()

    await user.type(await screen.findByRole('textbox', { name: /your name/i }), 'Ann')
    await user.click(screen.getByRole('button', { name: /submit/i }))

    expect(await screen.findByText('thanks page')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/f/abc123/thanks')
    const post = calls.find((c) => c.method === 'POST')
    expect(post?.body).toEqual({ answers: [{ questionId: 11, value: 'Ann' }] })
    expect(post?.headers.get('X-Manage-Token')).toBeNull()
  })

  it('shows the not-found state on 404', async () => {
    mockApi({ 'GET /public/forms/abc123': { status: 404, body: { detail: 'Form not found' } } })
    renderPage()
    expect(await screen.findByRole('heading', { name: /form not found/i })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument()
  })

  it('shows a generic error with retry on 500', async () => {
    const user = userEvent.setup()
    const { fetch } = mockApi({ 'GET /public/forms/abc123': { status: 500, body: { detail: 'boom' } } })
    renderPage()
    expect(await screen.findByText(/couldn.t load this form/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /try again/i }))
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2))
  })

  it('shows the closed notice for a closed form', async () => {
    mockApi({ 'GET /public/forms/abc123': { body: { ...form, status: 'closed' } } })
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Cafe Luna feedback is closed' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument()
  })

  it('maps a 422 to the right question and stays on the page', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /public/forms/abc123': { body: form },
      'POST /public/forms/abc123/responses': {
        status: 422,
        body: { detail: [{ loc: ['answers', 12], msg: 'Answer must be at most 5000 characters', type: 'value_error' }] },
      },
    })
    renderPage()
    await user.type(await screen.findByRole('textbox', { name: /your name/i }), 'Ann')
    await user.type(screen.getByRole('textbox', { name: /anything else/i }), 'Long text')
    await user.click(screen.getByRole('button', { name: /submit/i }))

    expect(await screen.findByText('Answer must be at most 5000 characters')).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /anything else/i })).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/f\/abc123$/)
  })

  it('refetches the form after a 409 and then shows it as closed', async () => {
    const user = userEvent.setup()
    let closed = false
    mockApi({
      'GET /public/forms/abc123': () => ({ body: closed ? { ...form, status: 'closed' } : form }),
      'POST /public/forms/abc123/responses': () => {
        closed = true
        return { status: 409, body: { detail: 'This form is not accepting responses' } }
      },
    })
    renderPage()
    await user.type(await screen.findByRole('textbox', { name: /your name/i }), 'Ann')
    await user.click(screen.getByRole('button', { name: /submit/i }))
    expect(await screen.findByRole('heading', { name: /is closed/i })).toBeInTheDocument()
  })
})
