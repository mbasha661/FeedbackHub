import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { TooltipProvider } from '@/components/ui/tooltip'
import { getMyForm, listMyForms } from '@/lib/myForms'
import HomePage from '@/pages/HomePage'
import { manageFormUrl } from '@/services/api'
import type { FormCreated, TemplateInfo } from '@/types/api'
import { LocationProbe, installDomPolyfills, makeForm, mockApi, newQueryClient, question } from './helpers/pageTestUtils'

const templates: TemplateInfo[] = [
  { id: 'blank', name: 'Blank', description: 'Start from scratch.', questionCount: 0 },
  { id: 'restaurant', name: 'Restaurant feedback', description: 'Food, service, ambience.', questionCount: 6 },
]

const created: FormCreated = {
  form: makeForm({
    id: 'new-form-1',
    slug: 'slug12345',
    title: 'Cafe Luna',
    questions: [question({ id: 1, type: 'rating', label: 'Food', position: 0 })],
  }),
  manageToken: 'secret-token-xyz',
  manageUrl: 'http://localhost:5173/manage/new-form-1#token=secret-token-xyz',
  publicUrl: 'http://localhost:5173/f/slug12345',
}

function renderHome() {
  return render(
    <QueryClientProvider client={newQueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/manage/:id" element={<p>builder page</p>} />
          </Routes>
          <LocationProbe />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

beforeAll(installDomPolyfills)
afterEach(() => {
  vi.unstubAllGlobals()
  installDomPolyfills()
})

describe('HomePage create flow', () => {
  it('creates a form from a template, saves it to My forms and shows the manage link warning', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({
      'GET /templates': { body: templates },
      'POST /forms': { status: 201, body: created },
    })
    renderHome()

    await user.click(screen.getAllByRole('button', { name: /create a form/i })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Form title'), 'Cafe Luna')
    await user.click(await within(dialog).findByRole('radio', { name: /restaurant feedback/i }))
    await user.click(within(dialog).getByRole('button', { name: /^create form$/i }))

    const ready = await screen.findByRole('dialog', { name: /your form is ready/i })
    expect(within(ready).getByText(/save this link, it's the only way back in/i)).toBeInTheDocument()
    expect(within(ready).getByDisplayValue(manageFormUrl('new-form-1', 'secret-token-xyz'))).toBeInTheDocument()

    const post = calls.find((c) => c.method === 'POST' && c.path === '/forms')
    expect(post?.body).toEqual({ title: 'Cafe Luna', description: null, template: 'restaurant' })

    expect(getMyForm('new-form-1')).toMatchObject({ title: 'Cafe Luna', token: 'secret-token-xyz' })
    expect(listMyForms()).toHaveLength(1)
  })

  it('validates the title on the client and does not call the API', async () => {
    const user = userEvent.setup()
    const { calls } = mockApi({ 'GET /templates': { body: templates } })
    renderHome()
    await user.click(screen.getAllByRole('button', { name: /create a form/i })[0])
    const dialog = await screen.findByRole('dialog')
    await user.click(within(dialog).getByRole('button', { name: /^create form$/i }))
    expect(await within(dialog).findByText('Give your form a title')).toBeInTheDocument()
    expect(calls.some((c) => c.method === 'POST')).toBe(false)
  })

  it('keeps the dialog open and saves nothing when the API fails (429)', async () => {
    const user = userEvent.setup()
    mockApi({
      'GET /templates': { body: templates },
      'POST /forms': { status: 429, body: { detail: 'Rate limit exceeded: 20 per 1 hour' } },
    })
    renderHome()
    await user.click(screen.getAllByRole('button', { name: /create a form/i })[0])
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Form title'), 'Too many')
    await user.click(within(dialog).getByRole('button', { name: /^create form$/i }))
    await waitFor(() => expect(within(dialog).getByRole('button', { name: /^create form$/i })).toBeEnabled())
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    expect(listMyForms()).toEqual([])
  })
})
