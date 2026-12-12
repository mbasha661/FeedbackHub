import { QueryClient } from '@tanstack/react-query'
import { isApiRequestError } from '@/services/api'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Don't retry client errors (401/403/404/409/422/429); retry network/5xx once
      retry: (failureCount, error) => {
        if (isApiRequestError(error) && error.status >= 400 && error.status < 500) return false
        return failureCount < 1
      },
    },
    mutations: {
      retry: false,
    },
  },
})
