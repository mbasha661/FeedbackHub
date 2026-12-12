import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiRequestError } from '@/services/api'

function mockFetch(status: number, body?: unknown) {
  const fn = vi.fn(async () =>
    new Response(body === undefined ? null : JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  )
  vi.stubGlobal('fetch', fn)
  return fn
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('api client', () => {
  it('sends the manage token and admin key headers', async () => {
    const fetchMock = mockFetch(200, { ok: true })
    await api.get('/forms/1', { manageToken: 'secret' })
    await api.get('/admin/stats', { adminKey: 'key' })
    const first = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    const second = fetchMock.mock.calls[1] as unknown as [string, RequestInit]
    expect(first[0]).toMatch(/\/api\/v1\/forms\/1$/)
    expect(new Headers(first[1].headers).get('X-Manage-Token')).toBe('secret')
    expect(new Headers(second[1].headers).get('X-Admin-Key')).toBe('key')
  })

  it('resolves undefined for 204', async () => {
    mockFetch(204)
    await expect(api.delete('/forms/1', { manageToken: 't' })).resolves.toBeUndefined()
  })

  it('throws ApiRequestError with friendly messages', async () => {
    mockFetch(403, { detail: 'Invalid manage token' })
    const error = await api.get('/forms/1').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiRequestError)
    expect((error as ApiRequestError).status).toBe(403)
    expect((error as ApiRequestError).message).toBe('This link does not grant access to this form.')
  })

  it('maps 422 validation details to field errors', async () => {
    mockFetch(422, { detail: [{ loc: ['body', 'title'], msg: 'Field required' }] })
    const error = (await api.post('/forms', {}).catch((e: unknown) => e)) as ApiRequestError
    expect(error.status).toBe(422)
    expect(error.fieldErrors).toEqual({ title: 'Field required' })
  })
})
