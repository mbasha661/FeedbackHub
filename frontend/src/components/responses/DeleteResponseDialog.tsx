import { Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { useDeleteResponse } from '@/hooks/useResponses'
import { getErrorMessage } from '@/services/api'
import type { ResponseItem } from '@/types/api'
import { formatSubmittedAt } from './answerFormat'

interface DeleteResponseDialogProps {
  formId: string
  token: string
  /** The response to delete; the dialog is open while this is set */
  response: ResponseItem | null
  onOpenChange: (open: boolean) => void
  onDeleted?: (responseId: string) => void
}

/** Confirms and deletes one response. */
export function DeleteResponseDialog({ formId, token, response, onOpenChange, onDeleted }: DeleteResponseDialogProps) {
  const del = useDeleteResponse(formId, token)

  function confirm() {
    if (!response) return
    const id = response.id
    del.mutate(id, {
      onSuccess: () => {
        toast.success('Response deleted')
        onDeleted?.(id)
        onOpenChange(false)
      },
      onError: (error) => toast.error(getErrorMessage(error)),
    })
  }

  return (
    <AlertDialog open={response !== null} onOpenChange={(open) => !del.isPending && onOpenChange(open)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete this response?</AlertDialogTitle>
          <AlertDialogDescription>
            {response ? `Submitted ${formatSubmittedAt(response.submittedAt)}. ` : ''}
            This permanently removes the response and its answers from results, insights and exports. This
            can&apos;t be undone.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={del.isPending}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={del.isPending}
            onClick={(event) => {
              event.preventDefault()
              confirm()
            }}
          >
            {del.isPending && <Loader2 className="animate-spin" aria-hidden="true" />}
            Delete response
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
