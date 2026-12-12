import { QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { useManageToken } from '@/hooks/useManageToken'
import { myForms } from '@/lib/myForms'
import { manageFormUrl } from '@/services/api'
import { makeForm, mockApi, newQueryClient } from './helpers/pageTestUtils'

function Probe() {
  const { token, verifying, invalidLink } = useManageToken()
  const location = useLocation()
  return (
    <>
      <p data-testid="token">{token ?? 'none'}</p>
      <p data-testid="url">{`${location.search}|${location.hash}`}</p>
      <p data-testid="state">{verifying ? 'verifying' : invalidLink ? 'invalid' : 'idle'}</p>
    </>
  )
}

function renderAt(url: string) {
  return render(
    <QueryClientProvider client={newQueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/manage/:id" element={<Probe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('useManageToken', () => {
  it('builds manage links with the token in the fragment', () => {
    expect(manageFormUrl('f1', 'a b')).toMatch(/\/manage\/f1#token=a%20b$/)
  })

  it('verifies a #token= before saving it, and strips it from the URL', async () => {
    const { calls } = mockApi({ 'GET /forms/f1': { body: makeForm({ title: 'Cafe' }) } })
    renderAt('/manage/f1#token=abc')
    expect(await screen.findByTestId('url')).toHaveTextContent(/^\|$/)
    await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('abc'))
    expect(calls[0].headers.get('X-Manage-Token')).toBe('abc')
    expect(myForms.get('f1')).toMatchObject({ token: 'abc', title: 'Cafe' })
  })

  it('still accepts the legacy ?token= and keeps other params', async () => {
    mockApi({ 'GET /forms/f1': { body: makeForm() } })
    renderAt('/manage/f1?token=abc&x=1')
    await waitFor(() => expect(screen.getByTestId('url')).toHaveTextContent('?x=1|'))
    await waitFor(() => expect(myForms.get('f1')?.token).toBe('abc'))
  })

  it('keeps a stored token until a different URL token is verified, then toasts', async () => {
    const success = vi.spyOn(toast, 'success')
    myForms.upsert({ id: 'f1', token: 'old', title: 'Kept title' })
    mockApi({ 'GET /forms/f1': { body: makeForm({ title: 'Kept title' }) } })
    renderAt('/manage/f1#token=new')
    expect(screen.getByTestId('token')).toHaveTextContent('old')
    await waitFor(() => expect(screen.getByTestId('token')).toHaveTextContent('new'))
    expect(myForms.get('f1')?.token).toBe('new')
    expect(success).toHaveBeenCalledWith('Manage link updated')
  })

  it('does not save a rejected URL token and keeps the stored one', async () => {
    const error = vi.spyOn(toast, 'error')
    myForms.upsert({ id: 'f1', token: 'old' })
    mockApi({ 'GET /forms/f1': { status: 403, body: { detail: 'Invalid manage token' } } })
    renderAt('/manage/f1#token=bad')
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('invalid'))
    expect(screen.getByTestId('token')).toHaveTextContent('old')
    expect(myForms.get('f1')?.token).toBe('old')
    expect(error).toHaveBeenCalled()
  })

  it('returns null for a rejected token with nothing stored', async () => {
    mockApi({ 'GET /forms/f1': { status: 401, body: { detail: 'Missing token' } } })
    renderAt('/manage/f1#token=bad')
    expect(screen.getByTestId('state')).toHaveTextContent('verifying')
    await waitFor(() => expect(screen.getByTestId('state')).toHaveTextContent('invalid'))
    expect(screen.getByTestId('token')).toHaveTextContent('none')
    expect(myForms.get('f1')).toBeNull()
  })

  it('falls back to the stored token, or null', () => {
    myForms.upsert({ id: 'f2', token: 'stored' })
    renderAt('/manage/f2')
    expect(screen.getByTestId('token')).toHaveTextContent('stored')
  })

  it('returns null without a token', () => {
    renderAt('/manage/unknown')
    expect(screen.getByTestId('token')).toHaveTextContent('none')
  })
})
