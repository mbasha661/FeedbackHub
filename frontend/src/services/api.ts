import type { ApiError } from '@/types/api'

/**
 * Typed fetch wrapper for the FeedbackHub API.
 *
 * - Base URL: `import.meta.env.VITE_API_URL` + `/api/v1`
 * - `manageToken` -> `X-Manage-Token` header, `adminKey` -> `X-Admin-Key` header
 * - Non-2xx responses throw `ApiRequestError` with status, raw detail and a friendly message
 * - 204 / empty bodies resolve to `undefined`
 */

const RAW_BASE = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '')
export const API_BASE_URL = `${RAW_BASE}/api/v1`

export const PUBLIC_BASE_URL = (
  import.meta.env.VITE_PUBLIC_BASE_URL ?? (typeof window !== 'undefined' ? window.location.origin : '')
).replace(/\/+$/, '')

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'

export type QueryValue = string | number | boolean | null | undefined
export type QueryParams = Record<string, QueryValue>

export interface RequestOptions {
  method?: HttpMethod
  /** JSON-serialisable request body */
  body?: unknown
  query?: QueryParams
  /** Sent as `X-Manage-Token` */
  manageToken?: string | null
  /** Sent as `X-Admin-Key` */
  adminKey?: string | null
  signal?: AbortSignal
  headers?: Record<string, string>
}

const STATUS_MESSAGES: Record<number, string> = {
  401: 'You need a valid manage link or key to do this.',
  403: 'This link does not grant access to this form.',
  404: 'We could not find what you were looking for.',
  409: 'This action is not possible in the current state.',
  422: 'Some fields are invalid. Please check and try again.',
  429: 'Too many requests. Please wait a moment and try again.',
}

/** Error thrown for any failed API request (HTTP error or network failure). */
export class ApiRequestError extends Error {
  readonly status: number
  readonly detail: ApiError['detail'] | null

  constructor(status: number, detail: ApiError['detail'] | null, message: string) {
    super(message)
    this.name = 'ApiRequestError'
    this.status = status
    this.detail = detail
  }

  /** Validation errors (422) as `{ field path -> message }`. Empty when detail is a string. */
  get fieldErrors(): Record<string, string> {
    if (!Array.isArray(this.detail)) return {}
    const out: Record<string, string> = {}
    for (const item of this.detail) {
      const key = item.loc.filter((part) => part !== 'body').join('.')
      out[key] = item.msg
    }
    return out
  }
}

export function isApiRequestError(error: unknown): error is ApiRequestError {
  return error instanceof ApiRequestError
}

/** Friendly message for any thrown value (for toasts). */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message
  if (error instanceof Error && error.message) return error.message
  return 'Something went wrong. Please try again.'
}

function isApiErrorBody(value: unknown): value is ApiError {
  if (typeof value !== 'object' || value === null || !('detail' in value)) return false
  const detail = (value as { detail: unknown }).detail
  return typeof detail === 'string' || Array.isArray(detail)
}

function friendlyMessage(status: number, detail: ApiError['detail'] | null): string {
  // Short backend messages (e.g. "Form must have at least one question") are more useful
  // than a generic one, except for auth errors where we keep our own wording.
  if (typeof detail === 'string' && detail.trim() && status !== 401 && status !== 403) {
    return detail
  }
  if (status === 422 && Array.isArray(detail) && detail.length > 0) {
    return `${STATUS_MESSAGES[422]} (${detail[0].msg})`
  }
  if (STATUS_MESSAGES[status]) return STATUS_MESSAGES[status]
  if (status >= 500) return 'The server had a problem. Please try again later.'
  return `Request failed (${status}).`
}

function buildUrl(path: string, query?: QueryParams): string {
  const url = new URL(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`)
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value))
      }
    }
  }
  return url.toString()
}

function buildHeaders(options: RequestOptions, hasJsonBody: boolean): Headers {
  const headers = new Headers(options.headers)
  if (!headers.has('Accept')) headers.set('Accept', 'application/json')
  if (hasJsonBody) headers.set('Content-Type', 'application/json')
  if (options.manageToken) headers.set('X-Manage-Token', options.manageToken)
  if (options.adminKey) headers.set('X-Admin-Key', options.adminKey)
  return headers
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const hasJsonBody = options.body !== undefined
  let response: Response
  try {
    response = await fetch(buildUrl(path, options.query), {
      method: options.method ?? 'GET',
      headers: buildHeaders(options, hasJsonBody),
      body: hasJsonBody ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    })
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ApiRequestError(0, null, 'Could not reach the server. Check your connection.')
  }

  if (!response.ok) {
    let detail: ApiError['detail'] | null = null
    try {
      const body: unknown = await response.json()
      if (isApiErrorBody(body)) detail = body.detail
    } catch {
      // Non-JSON error body: keep detail null
    }
    throw new ApiRequestError(response.status, detail, friendlyMessage(response.status, detail))
  }
  return response
}

/** Perform a request and parse the JSON response as `T` (`undefined` for 204 / empty body). */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const response = await send(path, options)
  if (response.status === 204) return undefined as T
  const text = await response.text()
  if (!text) return undefined as T
  return JSON.parse(text) as T
}

type BodylessOptions = Omit<RequestOptions, 'method' | 'body'>

export const api = {
  get: <T>(path: string, options?: BodylessOptions) => apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
    apiRequest<T>(path, { ...options, method: 'POST', body }),
  put: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
    apiRequest<T>(path, { ...options, method: 'PUT', body }),
  patch: <T>(path: string, body?: unknown, options?: BodylessOptions) =>
    apiRequest<T>(path, { ...options, method: 'PATCH', body }),
  delete: <T = void>(path: string, options?: BodylessOptions) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' }),
}

function filenameFromDisposition(header: string | null): string | null {
  if (!header) return null
  const star = /filename\*=UTF-8''([^;]+)/i.exec(header)
  if (star) {
    try {
      return decodeURIComponent(star[1].trim())
    } catch {
      // fall through to plain filename
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(header)
  return plain ? plain[1].trim() : null
}

/**
 * Download a file that needs auth headers (e.g. the CSV export).
 * Uses fetch -> blob -> object URL -> temporary <a download>.
 * Returns the filename used.
 */
export async function downloadFile(
  path: string,
  options: BodylessOptions & { fallbackFilename?: string } = {},
): Promise<string> {
  const { fallbackFilename = 'download', ...rest } = options
  const response = await send(path, { ...rest, method: 'GET', headers: { Accept: '*/*', ...rest.headers } })
  const blob = await response.blob()
  const filename = filenameFromDisposition(response.headers.get('Content-Disposition')) ?? fallbackFilename
  const objectUrl = URL.createObjectURL(blob)
  try {
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = filename
    link.rel = 'noopener'
    document.body.appendChild(link)
    link.click()
    link.remove()
  } finally {
    // Give the browser a tick to start the download before revoking
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0)
  }
  return filename
}

/** Public link for a form slug. */
export function publicFormUrl(slug: string): string {
  return `${PUBLIC_BASE_URL}/f/${slug}`
}

/** Manage link for a form. The token sits in the URL fragment, so it is never sent to servers. */
export function manageFormUrl(id: string, token: string): string {
  return `${PUBLIC_BASE_URL}/manage/${id}#token=${encodeURIComponent(token)}`
}

export default api
