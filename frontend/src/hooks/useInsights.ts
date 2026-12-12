import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { usePendingPoll } from '@/hooks/useResponses'
import { api, isApiRequestError } from '@/services/api'
import type { AiSummary, Form, Insights } from '@/types'

export const insightsKeys = {
  insights: (formId: string) => ['insights', formId] as const,
  aiSummary: (formId: string) => ['ai-summary', formId] as const,
  /** Shared with the builder agents: GET /forms/{id} */
  form: (formId: string) => ['form', formId] as const,
}

/** True while text answers are still waiting for AI sentiment. */
export function hasPendingInsights(data: Insights): boolean {
  return Boolean(data.sentiment?.enabled && data.sentiment.pending > 0)
}

/**
 * GET /forms/{id}/insights (manage token). Polls while sentiment analysis is pending,
 * for at most 2 minutes (same bounded polling as the responses list).
 */
export function useInsights(formId: string, manageToken: string) {
  const poll = usePendingPoll<Insights>(hasPendingInsights)
  return useQuery({
    queryKey: insightsKeys.insights(formId),
    queryFn: ({ signal }) => api.get<Insights>(`/forms/${formId}/insights`, { manageToken, signal }),
    refetchInterval: poll.refetchInterval,
  })
}

/** GET /forms/{id} for question labels/positions. Uses the shared ["form", id] cache key. */
export function useInsightsForm(formId: string, manageToken: string) {
  return useQuery({
    queryKey: insightsKeys.form(formId),
    queryFn: ({ signal }) => api.get<Form>(`/forms/${formId}`, { manageToken, signal }),
  })
}

/**
 * GET /forms/{id}/ai-summary. Resolves to `null` when none has been generated yet (404).
 * Other errors (e.g. 503 "AI not configured") surface as query errors.
 */
export function useAiSummary(formId: string, manageToken: string) {
  return useQuery({
    queryKey: insightsKeys.aiSummary(formId),
    queryFn: async ({ signal }): Promise<AiSummary | null> => {
      try {
        return await api.get<AiSummary>(`/forms/${formId}/ai-summary`, { manageToken, signal })
      } catch (error) {
        if (isApiRequestError(error) && error.status === 404) return null
        throw error
      }
    },
  })
}

/** POST /forms/{id}/ai-summary: generate or refresh. 409 too few answers, 503 AI off, 429 rate limit. */
export function useGenerateAiSummary(formId: string, manageToken: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<AiSummary>(`/forms/${formId}/ai-summary`, undefined, { manageToken }),
    onSuccess: (summary) => {
      queryClient.setQueryData(insightsKeys.aiSummary(formId), summary)
    },
  })
}
