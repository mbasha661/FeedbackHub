import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminKeyGate } from '@/components/admin/AdminKeyGate'
import { useAdminSession } from '@/hooks/useAdmin'
import { ADMIN_KEY_STORAGE_KEY, setAdminKey } from '@/lib/adminKey'
import { ApiRequestError, api } from '@/services/api'

vi.mock('@/services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/services/api')>()
  return { ...actual, api: { ...actual.api, get: vi.fn(), post: vi.fn(), delete: vi.fn() } }
})

const stats = { totalForms: 3, publishedForms: 2, totalResponses: 10, responsesLast7Days: 4 }

function Secret() {
  const { logout } = useAdminSession()
  return (
    <div>
      <p>Admin content</p>
      <button type="button" onClick={logout}>
        Log out
      </button>
    </div>
  )
}

function renderGate() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <AdminKeyGate>
        <Secret />
      </AdminKeyGate>
    </QueryClientProvider>,
  )
}

describe('AdminKeyGate', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockReset()
  })

  it('verifies the key with /admin/stats and stores it in sessionStorage', async () => {
    vi.mocked(api.get).mockResolvedValue(stats)
    renderGate()
    await userEvent.type(screen.getByLabelText(/admin key/i), '  secret-key ')
    await userEvent.click(screen.getByRole('button', { name: /unlock/i }))

    expect(await screen.findByText('Admin content')).toBeInTheDocument()
    expect(api.get).toHaveBeenCalledWith('/admin/stats', { adminKey: 'secret-key' })
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE_KEY)).toBe('secret-key')
    expect(window.localStorage.getItem(ADMIN_KEY_STORAGE_KEY)).toBeNull()
  })

  it('shows an error and stores nothing on 401', async () => {
    vi.mocked(api.get).mockImplementation(async () => { throw new ApiRequestError(401, 'Invalid admin key', 'nope') })
    renderGate()
    await userEvent.type(screen.getByLabelText(/admin key/i), 'wrong')
    await userEvent.click(screen.getByRole('button', { name: /unlock/i }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/not accepted/i)
    expect(screen.queryByText('Admin content')).not.toBeInTheDocument()
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE_KEY)).toBeNull()
  })

  it('clears a stored key that the server rejects', async () => {
    setAdminKey('revoked')
    vi.mocked(api.get).mockImplementation(async () => { throw new ApiRequestError(401, null, 'nope') })
    renderGate()

    expect(await screen.findByRole('alert')).toHaveTextContent(/sign in again/i)
    await waitFor(() => expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE_KEY)).toBeNull())
  })

  it('accepts a stored valid key and logs out', async () => {
    setAdminKey('good')
    vi.mocked(api.get).mockResolvedValue(stats)
    renderGate()
    expect(await screen.findByText('Admin content')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /log out/i }))
    expect(screen.getByLabelText(/admin key/i)).toBeInTheDocument()
    expect(window.sessionStorage.getItem(ADMIN_KEY_STORAGE_KEY)).toBeNull()
  })
})
