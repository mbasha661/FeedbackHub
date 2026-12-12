import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams, type Location } from 'react-router-dom'
import { toast } from 'sonner'
import { getMyForm, upsertMyForm } from '@/lib/myForms'
import { api, isApiRequestError } from '@/services/api'
import type { Form } from '@/types/api'

export interface UseManageTokenResult {
  /** Verified (or previously stored) manage token for the current form, or null. */
  token: string | null
  /** Form id from the route (`/manage/:id`). */
  formId: string | null
  /** A token from the URL is being checked and there is no stored token to fall back to. */
  verifying: boolean
  /** The token from the URL was rejected (or could not be checked). */
  invalidLink: boolean
}

/** Read the manage token from `#token=` (preferred) or the legacy `?token=`. */
export function readUrlToken(location: Pick<Location, 'hash' | 'search'>): string | null {
  const fromHash = new URLSearchParams(location.hash.replace(/^#/, '')).get('token')
  if (fromHash) return fromHash
  return new URLSearchParams(location.search).get('token') || null
}

function withoutToken(raw: string, prefix: '?' | '#'): string {
  const params = new URLSearchParams(raw.replace(/^[?#]/, ''))
  params.delete('token')
  const rest = params.toString()
  return rest ? `${prefix}${rest}` : ''
}

/**
 * For `/manage/:id` routes. A token in the URL (`#token=` or `?token=`) is stripped from the
 * address bar immediately, then verified with GET /forms/{id}. Only a verified token is saved
 * to "My forms"; until then (and if it is rejected) any token already stored is kept.
 */
export function useManageToken(formIdOverride?: string): UseManageTokenResult {
  const params = useParams<{ id: string }>()
  const formId = formIdOverride ?? params.id ?? null
  const location = useLocation()
  const navigate = useNavigate()
  const [urlToken] = useState(() => readUrlToken(location))
  const handled = useRef<string | null>(null)

  // Strip the token from the URL right away (history.replaceState via the router).
  const hasTokenInUrl = readUrlToken(location) !== null
  useEffect(() => {
    if (!hasTokenInUrl) return
    navigate(
      {
        pathname: location.pathname,
        search: withoutToken(location.search, '?'),
        hash: withoutToken(location.hash, '#'),
      },
      { replace: true, state: location.state as unknown },
    )
  }, [hasTokenInUrl, location.pathname, location.search, location.hash, location.state, navigate])

  const stored = formId ? (getMyForm(formId)?.token ?? null) : null
  const needsCheck = Boolean(formId && urlToken && urlToken !== stored)

  const check = useQuery({
    queryKey: ['manage-token-check', formId, urlToken],
    queryFn: ({ signal }) => api.get<Form>(`/forms/${formId}`, { manageToken: urlToken, signal }),
    enabled: needsCheck,
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  })

  useEffect(() => {
    if (!formId || !urlToken || !needsCheck) return
    const key = `${formId}:${urlToken}`
    if (handled.current === key) return
    if (check.isSuccess) {
      handled.current = key
      const previous = getMyForm(formId)?.token ?? null
      upsertMyForm({ id: formId, token: urlToken, title: check.data.title })
      if (previous && previous !== urlToken) toast.success('Manage link updated')
    } else if (check.isError) {
      handled.current = key
      const error = check.error
      const rejected = isApiRequestError(error) && (error.status === 401 || error.status === 403)
      const base = rejected ? 'This manage link is not valid.' : 'Could not check this manage link.'
      toast.error(stored ? `${base} Using the link saved in this browser.` : base)
    }
  }, [formId, urlToken, needsCheck, check.isSuccess, check.isError, check.data, check.error, stored])

  let token: string | null = stored
  if (formId && urlToken && (urlToken === stored || check.isSuccess)) token = urlToken
  if (!formId) token = null

  return {
    token,
    formId,
    verifying: needsCheck && check.isPending && !stored,
    invalidLink: needsCheck && check.isError,
  }
}
