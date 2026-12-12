import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MyFormsList } from '@/components/home/MyFormsList'
import { TooltipProvider } from '@/components/ui/tooltip'
import { myForms } from '@/lib/myForms'
import type { Form } from '@/types/api'

const liveForm: Form = {
  id: 'live',
  slug: 'abcdefghij',
  title: 'Live title from API',
  description: null,
  status: 'published',
  thankYouMessage: null,
  questions: [],
  responseCount: 7,
  createdAt: '2026-12-01T10:00:00Z',
  updatedAt: '2026-12-01T10:00:00Z',
  publishedAt: '2026-12-01T10:00:00Z',
  closedAt: null,
  adminLocked: false,
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <TooltipProvider>
        <MemoryRouter>
          <MyFormsList />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('MyFormsList', () => {
  it('shows a friendly empty state', () => {
    vi.stubGlobal('fetch', vi.fn())
    renderList()
    expect(screen.getByText('No forms yet')).toBeInTheDocument()
  })

  it('loads live data with the manage token and offers removal for 404s', async () => {
    myForms.upsert({ id: 'live', token: 'tok-live', title: 'Old title', createdAt: '2026-12-02T00:00:00Z' })
    myForms.upsert({ id: 'gone', token: 'tok-gone', title: 'Deleted form', createdAt: '2026-12-01T00:00:00Z' })
    const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input)
      const token = new Headers(init?.headers).get('X-Manage-Token')
      if (url.endsWith('/forms/live') && token === 'tok-live') return Promise.resolve(jsonResponse(200, liveForm))
      return Promise.resolve(jsonResponse(404, { detail: 'Form not found' }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const user = userEvent.setup()
    renderList()

    expect(await screen.findByText('Live title from API')).toBeInTheDocument()
    expect(screen.getByText('7 responses')).toBeInTheDocument()
    expect(screen.getByText('Published')).toBeInTheDocument()

    await user.click(await screen.findByRole('button', { name: 'Remove from list' }))
    expect(screen.queryByText('Deleted form')).not.toBeInTheDocument()
    expect(myForms.get('gone')).toBeNull()
    expect(myForms.get('live')?.title).toBe('Live title from API')
  })
})
