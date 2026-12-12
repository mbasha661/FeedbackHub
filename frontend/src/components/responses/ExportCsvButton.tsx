import { Download, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useExportCsv } from '@/hooks/useResponses'
import { getErrorMessage } from '@/services/api'

interface ExportCsvButtonProps {
  formId: string
  token: string
  disabled?: boolean
}

/** Downloads all responses as CSV (authenticated download via `downloadFile`). */
export function ExportCsvButton({ formId, token, disabled }: ExportCsvButtonProps) {
  const exportCsv = useExportCsv(formId, token)
  return (
    <Button
      variant="outline"
      disabled={disabled || exportCsv.isPending}
      onClick={() =>
        exportCsv.mutate(undefined, {
          onSuccess: (filename) => toast.success(`Downloaded ${filename}`),
          onError: (error) => toast.error(getErrorMessage(error)),
        })
      }
    >
      {exportCsv.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Download aria-hidden="true" />}
      {exportCsv.isPending ? 'Exporting…' : 'Export CSV'}
    </Button>
  )
}
