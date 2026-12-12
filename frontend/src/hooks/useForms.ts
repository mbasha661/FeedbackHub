import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { api, getErrorMessage } from '@/services/api'
import { removeMyForm, updateMyFormTitle, upsertMyForm } from '@/lib/myForms'
import type { CreateFormRequest, Form, FormCreated, Question, TemplateInfo } from '@/types/api'

/* -------------------------------------------------------------------------- */
/* Keys & request bodies                                                       */
/* -------------------------------------------------------------------------- */

export const formKeys = {
  form: (id: string) => ['form', id] as const,
  templates: ['templates'] as const,
}

/** Body of POST /forms/{id}/questions and PUT /forms/{id}/questions/{qid}. */
export type QuestionInput = Pick<Question, 'type' | 'label' | 'helpText' | 'required' | 'options'>

/** Body of PUT /forms/{id}. */
export type UpdateFormInput = Partial<Pick<Form, 'title' | 'description' | 'thankYouMessage'>>

export interface UpdateQuestionVariables {
  questionId: number
  data: QuestionInput
}

export interface ReorderQuestionsVariables {
  questionIds: number[]
}

/* -------------------------------------------------------------------------- */
/* Helpers                                                                     */
/* -------------------------------------------------------------------------- */

function encodeId(id: string): string {
  return encodeURIComponent(id)
}

function sortByPosition(questions: Question[]): Question[] {
  return [...questions].sort((a, b) => a.position - b.position)
}

/** Apply `update` to the cached form (no-op if not cached). Returns the previous value. */
function patchCachedForm(
  qc: QueryClient,
  id: string,
  update: (form: Form) => Form,
): Form | undefined {
  const previous = qc.getQueryData<Form>(formKeys.form(id))
  if (previous) qc.setQueryData<Form>(formKeys.form(id), update(previous))
  return previous
}

/** Stable `select` so TanStack Query can memoise the sorted result. */
function selectSortedForm(form: Form): Form {
  return { ...form, questions: sortByPosition(form.questions) }
}

function toastError(error: unknown): void {
  toast.error(getErrorMessage(error))
}

interface Snapshot {
  previous: Form | undefined
}

/** Save a newly created / duplicated form in this browser and seed the query cache. */
function rememberCreated(qc: QueryClient, created: FormCreated): void {
  upsertMyForm({
    id: created.form.id,
    title: created.form.title,
    token: created.manageToken,
    createdAt: created.form.createdAt,
  })
  qc.setQueryData<Form>(formKeys.form(created.form.id), created.form)
}

/* -------------------------------------------------------------------------- */
/* Queries                                                                     */
/* -------------------------------------------------------------------------- */

/** GET /forms/{id} with the manage token. Disabled until both id and token are known. */
export function useForm(id: string | null | undefined, token: string | null | undefined) {
  return useQuery({
    queryKey: formKeys.form(id ?? ''),
    queryFn: ({ signal }) =>
      api.get<Form>(`/forms/${encodeId(id ?? '')}`, { manageToken: token, signal }),
    enabled: Boolean(id && token),
    select: selectSortedForm,
  })
}

/** GET /templates (public, static, cached for the session). */
export function useTemplates() {
  return useQuery({
    queryKey: formKeys.templates,
    queryFn: ({ signal }) => api.get<TemplateInfo[]>('/templates', { signal }),
    staleTime: Infinity,
  })
}

/* -------------------------------------------------------------------------- */
/* Form mutations                                                              */
/* -------------------------------------------------------------------------- */

/** POST /forms. On success the form + token are saved to "My forms". */
export function useCreateForm() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateFormRequest) => api.post<FormCreated>('/forms', body),
    onSuccess: (created) => rememberCreated(qc, created),
    onError: toastError,
  })
}

/** PUT /forms/{id} (title / description / thank-you message), optimistic. */
export function useUpdateForm(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation<Form, unknown, UpdateFormInput, Snapshot>({
    mutationFn: (body) => api.put<Form>(`/forms/${encodeId(id)}`, body, { manageToken: token }),
    onMutate: async (body) => {
      await qc.cancelQueries({ queryKey: formKeys.form(id) })
      const previous = patchCachedForm(qc, id, (form) => ({ ...form, ...body }))
      return { previous }
    },
    onError: (error, _body, context) => {
      if (context?.previous) qc.setQueryData(formKeys.form(id), context.previous)
      toastError(error)
    },
    onSuccess: (form) => {
      if (form) {
        qc.setQueryData(formKeys.form(id), form)
        updateMyFormTitle(id, form.title)
      } else {
        void qc.invalidateQueries({ queryKey: formKeys.form(id) })
      }
    },
  })
}

/** DELETE /forms/{id}. Also removes the form from "My forms" and the cache. */
export function useDeleteForm(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.delete(`/forms/${encodeId(id)}`, { manageToken: token }),
    onSuccess: () => {
      removeMyForm(id)
      qc.removeQueries({ queryKey: formKeys.form(id) })
    },
    onError: toastError,
  })
}

function useStatusMutation(id: string, token: string, action: 'publish' | 'close') {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () => api.post<Form>(`/forms/${encodeId(id)}/${action}`, undefined, { manageToken: token }),
    onSuccess: (form) => {
      if (form) qc.setQueryData(formKeys.form(id), form)
      else void qc.invalidateQueries({ queryKey: formKeys.form(id) })
    },
    onError: toastError,
  })
}

/** POST /forms/{id}/publish (draft or closed -> published). */
export function usePublishForm(id: string, token: string) {
  return useStatusMutation(id, token, 'publish')
}

/** POST /forms/{id}/close (published -> closed). */
export function useCloseForm(id: string, token: string) {
  return useStatusMutation(id, token, 'close')
}

/** POST /forms/{id}/duplicate. The copy (new id + token) is saved to "My forms". */
export function useDuplicateForm(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: () =>
      api.post<FormCreated>(`/forms/${encodeId(id)}/duplicate`, undefined, { manageToken: token }),
    onSuccess: (created) => rememberCreated(qc, created),
    onError: toastError,
  })
}

/* -------------------------------------------------------------------------- */
/* Question mutations                                                          */
/* -------------------------------------------------------------------------- */

/** POST /forms/{id}/questions (appended at the end). */
export function useAddQuestion(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (body: QuestionInput) =>
      api.post<Question>(`/forms/${encodeId(id)}/questions`, body, { manageToken: token }),
    onSuccess: (question) => {
      if (question) {
        patchCachedForm(qc, id, (form) => ({
          ...form,
          questions: sortByPosition([...form.questions.filter((q) => q.id !== question.id), question]),
        }))
      } else {
        void qc.invalidateQueries({ queryKey: formKeys.form(id) })
      }
    },
    onError: toastError,
  })
}

/** PUT /forms/{id}/questions/{qid}, optimistic (used by the debounced autosave). */
export function useUpdateQuestion(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation<Question, unknown, UpdateQuestionVariables, Snapshot>({
    mutationFn: ({ questionId, data }) =>
      api.put<Question>(`/forms/${encodeId(id)}/questions/${questionId}`, data, { manageToken: token }),
    onMutate: async ({ questionId, data }) => {
      await qc.cancelQueries({ queryKey: formKeys.form(id) })
      const previous = patchCachedForm(qc, id, (form) => ({
        ...form,
        questions: form.questions.map((q) => (q.id === questionId ? { ...q, ...data } : q)),
      }))
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) qc.setQueryData(formKeys.form(id), context.previous)
      toastError(error)
    },
    onSuccess: (question, { questionId }) => {
      if (!question) return
      patchCachedForm(qc, id, (form) => ({
        ...form,
        questions: form.questions.map((q) => (q.id === questionId ? question : q)),
      }))
    },
  })
}

/** DELETE /forms/{id}/questions/{qid}, optimistic. */
export function useDeleteQuestion(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation<void, unknown, number, Snapshot>({
    mutationFn: (questionId) =>
      api.delete(`/forms/${encodeId(id)}/questions/${questionId}`, { manageToken: token }),
    onMutate: async (questionId) => {
      await qc.cancelQueries({ queryKey: formKeys.form(id) })
      const previous = patchCachedForm(qc, id, (form) => ({
        ...form,
        questions: form.questions.filter((q) => q.id !== questionId),
      }))
      return { previous }
    },
    onError: (error, _questionId, context) => {
      if (context?.previous) qc.setQueryData(formKeys.form(id), context.previous)
      toastError(error)
    },
  })
}

/** PUT /forms/{id}/questions/order, optimistic; re-syncs positions from the server afterwards. */
export function useReorderQuestions(id: string, token: string) {
  const qc = useQueryClient()
  return useMutation<unknown, unknown, ReorderQuestionsVariables, Snapshot>({
    mutationFn: (body) =>
      api.put<unknown>(`/forms/${encodeId(id)}/questions/order`, body, { manageToken: token }),
    onMutate: async ({ questionIds }) => {
      await qc.cancelQueries({ queryKey: formKeys.form(id) })
      const previous = patchCachedForm(qc, id, (form) => {
        const byId = new Map(form.questions.map((q) => [q.id, q]))
        const ordered = questionIds
          .map((qid) => byId.get(qid))
          .filter((q): q is Question => q !== undefined)
          .map((q, index) => ({ ...q, position: index }))
        return { ...form, questions: ordered }
      })
      return { previous }
    },
    onError: (error, _vars, context) => {
      if (context?.previous) qc.setQueryData(formKeys.form(id), context.previous)
      toastError(error)
    },
    onSettled: () => qc.invalidateQueries({ queryKey: formKeys.form(id) }),
  })
}
