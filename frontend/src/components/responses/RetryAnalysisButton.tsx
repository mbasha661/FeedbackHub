import { Loader2, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useRetrySentiment } from '@/hooks/useResponses'
import { getErrorMessage } from '@/services/api'

interface RetryAnalysisButtonProps {
  formId: string
  token: string
  /** Called after the retry was accepted (e.g. to re-arm polling) */
  onQueued?: (queued: number) => void
}

/** Re-queues pending/failed sentiment analysis for the form. */
export function RetryAnalysisButton({ formId, token, onQueued }: RetryAnalysisButtonProps) {
  const retry = useRetrySentiment(formId, token)
  return (
    <Button
      variant="outline"
      disabled={retry.isPending}
      onClick={() =>
        retry.mutate(undefined, {
          onSuccess: ({ queued }) => {
            onQueued?.(queued)
            if (queued === 0) toast.info('Nothing to retry: all answers are analyzed.')
            else toast.success(`${queued} answer${queued === 1 ? '' : 's'} queued for analysis`)
          },
          onError: (error) => toast.error(getErrorMessage(error)),
        })
      }
    >
      {retry.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
      Retry analysis
    </Button>
  )
}
