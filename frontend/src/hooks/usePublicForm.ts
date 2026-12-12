import { useMutation, useQuery } from '@tanstack/react-query'
import { api } from '@/services/api'
import type { PublicForm, SubmitResponse } from '@/types/api'

export const publicFormKeys = {
  form: (slug: string) => ['public-form', slug] as const,
}

/** GET /public/forms/{slug}. 404 (unknown or draft) surfaces as an `ApiRequestError` with status 404. */
export function usePublicForm(slug: string | undefined) {
  return useQuery({
    queryKey: publicFormKeys.form(slug ?? ''),
    queryFn: ({ signal }) => api.get<PublicForm>(`/public/forms/${encodeURIComponent(slug ?? '')}`, { signal }),
    enabled: Boolean(slug),
    staleTime: 60_000,
  })
}

/**
 * POST /public/forms/{slug}/responses -> 201 `{ id }`.
 * Errors: 409 (form closed), 422 (`fieldErrors` keyed `answers.<questionId>`), 429 (rate limited).
 */
export function useSubmitResponse(slug: string | undefined) {
  return useMutation({
    mutationFn: (body: SubmitResponse) =>
      api.post<{ id: string }>(`/public/forms/${encodeURIComponent(slug ?? '')}/responses`, body),
  })
}
