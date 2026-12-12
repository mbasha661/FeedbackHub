import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import BuilderPage from '@/pages/BuilderPage'
import { getMyForm } from '@/lib/myForms'
import { installDomPolyfills, makeForm, mockApi, question, renderManagePage } from './helpers/pageTestUtils'

beforeAll(installDomPolyfills)
afterEach(() => {
  vi.unstubAllGlobals()
  installDomPolyfills()
})

describe('BuilderPage', () => {
  it('loads the form with the manage token and saves the token to My forms', async () => {
    const form = makeForm({
      questions: [question({ id: 7, type: 'rating', label: 'How was your visit?', position: 0 })],
    })
    const { calls } = mockApi({ 'GET /forms/f1': { body: form } })
    renderManagePage(<BuilderPage />)

    expect(await screen.findByDisplayValue('Cafe Luna feedback')).toBeInTheDocument()
    expect(screen.getByDisplayValue('How was your visit?')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /publish/i })).toBeEnabled()
    expect(calls[0].headers.get('X-Manage-Token')).toBe('tok-123')
    expect(getMyForm('f1')?.token).toBe('tok-123')
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/manage\/f1$/))
  })

  it('shows a locked banner and disables Reopen for an admin-locked form', async () => {
    const form = makeForm({
      status: 'closed',
      adminLocked: true,
      questions: [question({ id: 7, type: 'rating', label: 'How was your visit?', position: 0 })],
    })
    mockApi({ 'GET /forms/f1': { body: form } })
    renderManagePage(<BuilderPage />)
    expect(await screen.findByText(/closed by an administrator\./i)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /reopen/i })).toBeDisabled()
  })

  it('disables Publish while the form has no questions', async () => {
    mockApi({ 'GET /forms/f1': { body: makeForm() } })
    renderManagePage(<BuilderPage />)
    expect(await screen.findByDisplayValue('Cafe Luna feedback')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /publish/i })).toBeDisabled()
    expect(screen.getByText('0/50 questions')).toBeInTheDocument()
  })

  it('adds a question through the API and enables Publish', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /forms/f1': { body: makeForm() },
      'POST /forms/f1/questions': ({ body }) => ({
        status: 201,
        body: { id: 21, position: 0, helpText: null, required: false, options: [], ...(body as object) },
      }),
    })
    renderManagePage(<BuilderPage />)

    await user.click(await screen.findByRole('button', { name: /short text/i }))

    expect(await screen.findByDisplayValue('Short answer question')).toBeInTheDocument()
    const post = calls.find((c) => c.method === 'POST')
    expect(post?.body).toEqual({
      type: 'short_text',
      label: 'Short answer question',
      helpText: null,
      required: false,
      options: [],
    })
    expect(post?.headers.get('X-Manage-Token')).toBe('tok-123')
    await waitFor(() => expect(screen.getByRole('button', { name: /publish/i })).toBeEnabled())
    expect(screen.getByText('1/50 questions')).toBeInTheDocument()
  })

  it('sends default options when adding a choice question', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /forms/f1': { body: makeForm() },
      'POST /forms/f1/questions': ({ body }) => ({ status: 201, body: { id: 22, position: 0, ...(body as object) } }),
    })
    renderManagePage(<BuilderPage />)
    await user.click(await screen.findByRole('button', { name: /multiple choice/i }))
    await waitFor(() => expect(calls.some((c) => c.method === 'POST')).toBe(true))
    expect(calls.find((c) => c.method === 'POST')?.body).toMatchObject({
      type: 'multiple_choice',
      options: ['Option 1', 'Option 2'],
    })
  })

  it('shows a no-access message for a wrong token (403)', async () => {
    mockApi({ 'GET /forms/f1': { status: 403, body: { detail: 'Invalid manage token' } } })
    renderManagePage(<BuilderPage />)
    expect(await screen.findByText('This manage link does not work')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /remove from my forms/i })).toBeInTheDocument()
  })

  it('shows "Form not found" on 404', async () => {
    mockApi({ 'GET /forms/f1': { status: 404, body: { detail: 'Form not found' } } })
    renderManagePage(<BuilderPage />)
    expect(await screen.findByText('Form not found')).toBeInTheDocument()
  })
})
