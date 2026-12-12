import { useCallback, useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { KeyRound, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Skeleton } from '@/components/ui/skeleton'
import { AdminSessionContext, adminKeys, useAdminStats, type AdminSession } from '@/hooks/useAdmin'
import { clearAdminKey, getAdminKey, setAdminKey } from '@/lib/adminKey'
import { api, getErrorMessage, isApiRequestError } from '@/services/api'
import type { AdminStats } from '@/types'

const ADMIN_KEY_REJECTED = 'That admin key was not accepted.'

function isUnauthorized(error: unknown): boolean {
  return isApiRequestError(error) && error.status === 401
}

/**
 * Asks for the admin API key, verifies it with GET /admin/stats and keeps it in sessionStorage.
 * A stored key is re-verified on load; a 401 clears it. Children get the key via `useAdminSession()`.
 */
export function AdminKeyGate({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient()
  const inputId = useId()
  const errorId = useId()
  const [key, setKey] = useState<string | null>(() => getAdminKey())
  const [draft, setDraft] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const stats = useAdminStats(key)
  const rejected = key !== null && isUnauthorized(stats.error)

  // A stored (or later revoked) key that the server rejects is removed from sessionStorage.
  useEffect(() => {
    if (rejected) clearAdminKey()
  }, [rejected])

  const logout = useCallback(() => {
    clearAdminKey()
    queryClient.removeQueries({ queryKey: adminKeys.all })
    setKey(null)
    setDraft('')
    setSubmitError(null)
  }, [queryClient])

  // Children only render once the key has been verified by a successful /admin/stats call.
  const verified = key !== null && !rejected && stats.data !== undefined
  const session = useMemo<AdminSession | null>(() => (verified && key ? { adminKey: key, logout } : null), [verified, key, logout])

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const candidate = draft.trim()
    if (!candidate) {
      setSubmitError('Enter the admin key.')
      return
    }
    setSubmitting(true)
    setSubmitError(null)
    try {
      const data = await api.get<AdminStats>('/admin/stats', { adminKey: candidate })
      setAdminKey(candidate)
      queryClient.setQueryData(adminKeys.stats(), data)
      setDraft('')
      setKey(candidate)
    } catch (error) {
      clearAdminKey()
      setSubmitError(isUnauthorized(error) ? ADMIN_KEY_REJECTED : getErrorMessage(error))
    } finally {
      setSubmitting(false)
    }
  }

  if (session) {
    return <AdminSessionContext.Provider value={session}>{children}</AdminSessionContext.Provider>
  }

  if (key && !rejected && stats.isPending) {
    return (
      <div className="space-y-3" role="status" aria-label="Checking admin key">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-24 w-full" />
      </div>
    )
  }

  if (key && !rejected && stats.isError) {
    return (
      <Card className="mx-auto w-full max-w-md">
        <CardContent className="space-y-3 py-6 text-center" role="alert">
          <p className="font-medium">Could not check the admin key</p>
          <p className="text-sm text-muted-foreground">{getErrorMessage(stats.error)}</p>
          <div className="flex justify-center gap-2">
            <Button type="button" variant="outline" onClick={() => void stats.refetch()}>
              Try again
            </Button>
            <Button type="button" variant="ghost" onClick={logout}>
              Use a different key
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const error = submitError ?? (rejected ? `${ADMIN_KEY_REJECTED} Please sign in again.` : null)

  return (
    <Card className="mx-auto w-full max-w-md">
      <CardHeader>
        <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <KeyRound className="size-5" aria-hidden="true" />
        </div>
        <CardTitle>Admin access</CardTitle>
        <CardDescription>
          Enter the server&apos;s admin API key. It is kept only in this browser tab (sessionStorage).
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          <div className="space-y-2">
            <Label htmlFor={inputId}>Admin key</Label>
            <Input
              id={inputId}
              type="password"
              autoComplete="current-password"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              disabled={submitting}
            />
            {error && (
              <p id={errorId} role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting && <Loader2 className="animate-spin" aria-hidden="true" />}
            {submitting ? 'Checking…' : 'Unlock admin'}
          </Button>
        </form>
      </CardContent>
    </Card>
  )
}
