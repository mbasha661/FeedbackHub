import { useRef } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient, type Query } from '@tanstack/react-query'
import { api, downloadFile } from '@/services/api'
import type { Form, Page, ResponseItem, SentimentRetryResult } from '@/types/api'

export const DEFAULT_PAGE_SIZE = 20
/** Poll every 5 s while answers are being analyzed, for at most 2 minutes. */
export const PENDING_POLL_MS = 5_000
export const PENDING_POLL_MAX_MS = 120_000

export const responseKeys = {
  all: (formId: string) => ['responses', formId] as const,
  page: (formId: string, page: number, pageSize: number) => ['responses', formId, 'page', page, pageSize] as const,
  detail: (formId: string, responseId: string) => ['responses', formId, 'detail', responseId] as const,
  /** Shared with the builder's GET /forms/{id} query (same key, same data). */
  form: (formId: string) => ['form', formId] as const,
}

const enc = encodeURIComponent

export function hasPendingSentiment(items: ResponseItem[]): boolean {
  return items.some((r) => r.answers.some((a) => a.sentimentStatus === 'pending'))
}

export function hasRetryableSentiment(items: ResponseItem[]): boolean {
  return items.some((r) => r.answers.some((a) => a.sentimentStatus === 'pending' || a.sentimentStatus === 'failed'))
}

/**
 * Bounded polling: returns a `refetchInterval` callback that polls every 5 s while `isPending(data)`,
 * gives up 2 minutes after pending answers were first seen, and a `restart()` to re-arm it.
 */
export function usePendingPoll<T>(isPending: (data: T) => boolean) {
  const since = useRef<{ key: string; at: number } | null>(null)

  const refetchInterval = (query: Query<T, Error, T, readonly unknown[]>): number | false => {
    const data = query.state.data
    if (data === undefined || !isPending(data)) {
      since.current = null
      return false
    }
    const key = query.queryHash
    const now = Date.now()
    if (!since.current || since.current.key !== key) since.current = { key, at: now }
    return now - since.current.at < PENDING_POLL_MAX_MS ? PENDING_POLL_MS : false
  }

  const restart = () => {
    since.current = null
  }

  return { refetchInterval, restart }
}

/** GET /forms/{id}/responses?page&pageSize: newest first; polls while sentiment is pending. */
export function useResponses(formId: string, token: string, page: number, pageSize = DEFAULT_PAGE_SIZE) {
  const poll = usePendingPoll<Page<ResponseItem>>((data) => hasPendingSentiment(data.items))
  const query = useQuery({
    queryKey: responseKeys.page(formId, page, pageSize),
    queryFn: ({ signal }) =>
      api.get<Page<ResponseItem>>(`/forms/${enc(formId)}/responses`, {
        manageToken: token,
        query: { page, pageSize },
        signal,
      }),
    enabled: Boolean(formId && token),
    placeholderData: keepPreviousData,
    refetchInterval: poll.refetchInterval,
  })
  return { ...query, restartPolling: poll.restart }
}

/** GET /forms/{id}/responses/{rid}. `placeholder` (e.g. the row from the list) is shown while it loads. */
export function useResponse(formId: string, token: string, responseId: string | null, placeholder?: ResponseItem) {
  const poll = usePendingPoll<ResponseItem>((data) => hasPendingSentiment([data]))
  return useQuery({
    queryKey: responseKeys.detail(formId, responseId ?? ''),
    queryFn: ({ signal }) =>
      api.get<ResponseItem>(`/forms/${enc(formId)}/responses/${enc(responseId ?? '')}`, { manageToken: token, signal }),
    enabled: Boolean(formId && token && responseId),
    placeholderData: placeholder && placeholder.id === responseId ? placeholder : undefined,
    refetchInterval: poll.refetchInterval,
  })
}

/** GET /forms/{id} for question labels; shares the `["form", id]` cache with the builder. */
export function useFormForLabels(formId: string, token: string) {
  return useQuery({
    queryKey: responseKeys.form(formId),
    queryFn: ({ signal }) => api.get<Form>(`/forms/${enc(formId)}`, { manageToken: token, signal }),
    enabled: Boolean(formId && token),
  })
}

/** DELETE /forms/{id}/responses/{rid} -> 204. Refreshes the list, the form (responseCount) and insights. */
export function useDeleteResponse(formId: string, token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (responseId: string) =>
      api.delete(`/forms/${enc(formId)}/responses/${enc(responseId)}`, { manageToken: token }),
    onSuccess: (_data, responseId) => {
      qc.removeQueries({ queryKey: responseKeys.detail(formId, responseId) })
      void qc.invalidateQueries({ queryKey: responseKeys.all(formId) })
      void qc.invalidateQueries({ queryKey: responseKeys.form(formId) })
      void qc.invalidateQueries({ queryKey: ['insights', formId] })
    },
  })
}

/** POST /forms/{id}/sentiment/retry -> 202 `{ queued }`. Refreshes responses so polling picks it up. */
export function useRetrySentiment(formId: string, token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.post<SentimentRetryResult>(`/forms/${enc(formId)}/sentiment/retry`, undefined, { manageToken: token }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: responseKeys.all(formId) })
      void qc.invalidateQueries({ queryKey: ['insights', formId] })
    },
  })
}

/** GET /forms/{id}/responses/export.csv via `downloadFile` (needs the token header). Resolves to the filename. */
export function useExportCsv(formId: string, token: string) {
  return useMutation({
    mutationFn: () =>
      downloadFile(`/forms/${enc(formId)}/responses/export.csv`, {
        manageToken: token,
        fallbackFilename: 'responses.csv',
      }),
  })
}
