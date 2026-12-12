/* eslint-disable react-refresh/only-export-components -- test-only helpers, never hot-reloaded */
/**
 * Helpers for page-level tests: a fetch mock keyed by "METHOD /path" (relative to /api/v1),
 * jsdom polyfills, and a router + query-client wrapper.
 */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, type RenderResult } from '@testing-library/react'
import type { ReactElement } from 'react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { vi, type Mock } from 'vitest'
import { ManageLayout } from '@/components/layout/ManageLayout'
import { upsertMyForm } from '@/lib/myForms'
import { TooltipProvider } from '@/components/ui/tooltip'
import { API_BASE_URL } from '@/services/api'
import type { Form, Question } from '@/types/api'

export function installDomPolyfills(): void {
  if (!('ResizeObserver' in globalThis)) {
    class ResizeObserverStub {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal('ResizeObserver', ResizeObserverStub)
  }
  if (!window.matchMedia) {
    vi.stubGlobal(
      'matchMedia',
      (query: string): MediaQueryList =>
        ({
          matches: false,
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false,
        }) as MediaQueryList,
    )
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {}
  if (!Element.prototype.hasPointerCapture) Element.prototype.hasPointerCapture = () => false
  if (!Element.prototype.releasePointerCapture) Element.prototype.releasePointerCapture = () => {}
}

export interface MockReply {
  status?: number
  body?: unknown
}

export type RouteHandler = MockReply | ((request: { url: URL; init: RequestInit | undefined; body: unknown }) => MockReply)

export interface FetchCall {
  method: string
  path: string
  url: URL
  headers: Headers
  body: unknown
}

/** Install a fetch mock. Keys look like "GET /forms/f1" (query string ignored). Unknown routes return 500. */
export function mockApi(routes: Record<string, RouteHandler>): { fetch: Mock; calls: FetchCall[] } {
  const calls: FetchCall[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
    const method = (init?.method ?? 'GET').toUpperCase()
    const path = url.href.startsWith(API_BASE_URL) ? url.pathname.replace(new URL(API_BASE_URL).pathname, '') : url.pathname
    const body: unknown = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined
    calls.push({ method, path, url, headers: new Headers(init?.headers), body })
    const handler = routes[`${method} ${path}`]
    const reply: MockReply = handler === undefined ? { status: 500, body: { detail: `unmocked ${method} ${path}` } } : typeof handler === 'function' ? handler({ url, init, body }) : handler
    const status = reply.status ?? 200
    if (status === 204) return new Response(null, { status })
    return new Response(JSON.stringify(reply.body ?? null), {
      status,
      headers: { 'Content-Type': 'application/json' },
    })
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetch: fetchMock, calls }
}

export function newQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } },
  })
}

/** Shows the current location so tests can assert on navigation. */
export function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{`${location.pathname}${location.search}`}</div>
}

/** Render a page under `/manage/:id` (ManageLayout provides formId/token via outlet context). */
export function renderManagePage(
  page: ReactElement,
  { child = '', formId = 'f1', token = 'tok-123' }: { child?: string; formId?: string; token?: string } = {},
): RenderResult {
  // Seed "My forms" so the page starts with a verified token (URL tokens are verified first).
  upsertMyForm({ id: formId, token })
  const path = `/manage/${formId}${child ? `/${child}` : ''}`
  return render(
    <QueryClientProvider client={newQueryClient()}>
      <TooltipProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/manage/:id" element={<ManageLayout />}>
              {child ? <Route path={child} element={page} /> : <Route index element={page} />}
            </Route>
            <Route path="*" element={<p>other page</p>} />
          </Routes>
          <LocationProbe />
        </MemoryRouter>
      </TooltipProvider>
    </QueryClientProvider>,
  )
}

export function question(partial: Partial<Question> & Pick<Question, 'id' | 'type' | 'label'>): Question {
  return { helpText: null, required: false, options: [], position: partial.id, ...partial }
}

export function makeForm(partial: Partial<Form> = {}): Form {
  return {
    id: 'f1',
    slug: 'abc123',
    title: 'Cafe Luna feedback',
    description: null,
    status: 'draft',
    thankYouMessage: null,
    questions: [],
    responseCount: 0,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    publishedAt: null,
    closedAt: null,
    adminLocked: false,
    ...partial,
  }
}
