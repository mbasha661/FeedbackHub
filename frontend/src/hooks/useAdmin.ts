import { createContext, useContext } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/services/api'
import type { AdminFormRow, AdminStats, FormStatus, Page } from '@/types'

export interface AdminFormsParams {
  q: string
  status: FormStatus | 'all'
  page: number
  pageSize: number
}

/** The admin key is never part of a query key (keeps it out of devtools/cache dumps). */
export const adminKeys = {
  all: ['admin'] as const,
  stats: () => ['admin', 'stats'] as const,
  forms: (params: AdminFormsParams) => ['admin', 'forms', params] as const,
}

/** GET /admin/stats. Disabled until a key is available. */
export function useAdminStats(adminKey: string | null) {
  return useQuery({
    queryKey: adminKeys.stats(),
    queryFn: ({ signal }) => api.get<AdminStats>('/admin/stats', { adminKey, signal }),
    enabled: Boolean(adminKey),
  })
}

/** GET /admin/forms?q&status&page&pageSize. Keeps the previous page visible while loading. */
export function useAdminForms(adminKey: string | null, params: AdminFormsParams) {
  return useQuery({
    queryKey: adminKeys.forms(params),
    queryFn: ({ signal }) =>
      api.get<Page<AdminFormRow>>('/admin/forms', {
        adminKey,
        signal,
        query: {
          q: params.q.trim() || undefined,
          status: params.status === 'all' ? undefined : params.status,
          page: params.page,
          pageSize: params.pageSize,
        },
      }),
    enabled: Boolean(adminKey),
    placeholderData: keepPreviousData,
  })
}

/** POST /admin/forms/{id}/close. Refreshes all admin queries. */
export function useAdminCloseForm(adminKey: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (formId: string) => api.post<unknown>(`/admin/forms/${formId}/close`, undefined, { adminKey }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

/** POST /admin/forms/{id}/unlock -> AdminFormRow. Lets the owner publish again. Refreshes all admin queries. */
export function useAdminUnlockForm(adminKey: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (formId: string) => api.post<AdminFormRow>(`/admin/forms/${formId}/unlock`, undefined, { adminKey }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

/** DELETE /admin/forms/{id} (204). Refreshes all admin queries. */
export function useAdminDeleteForm(adminKey: string | null) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (formId: string) => api.delete(`/admin/forms/${formId}`, { adminKey }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: adminKeys.all }),
  })
}

/** Provided by `AdminKeyGate` to the admin pages. */
export interface AdminSession {
  adminKey: string
  /** Clear the key from sessionStorage and the cache, returning to the key prompt. */
  logout: () => void
}

export const AdminSessionContext = createContext<AdminSession | null>(null)

/** Read the verified admin key inside `AdminKeyGate`. */
export function useAdminSession(): AdminSession {
  const session = useContext(AdminSessionContext)
  if (!session) throw new Error('useAdminSession must be used inside <AdminKeyGate>')
  return session
}
