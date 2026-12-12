import { Link } from 'react-router-dom'
import { BarChart3, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { publicFormUrl } from '@/services/api'
import type { FormStatus } from '@/types'

interface InsightsEmptyStateProps {
  slug?: string
  status?: FormStatus
}

/** Shown when a form has no responses yet, with a hint on how to share it. */
export function InsightsEmptyState({ slug, status }: InsightsEmptyStateProps) {
  const url = slug ? publicFormUrl(slug) : null

  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast.success('Link copied')
    } catch {
      toast.error('Could not copy the link. Select it and copy it manually.')
    }
  }

  return (
    <Card>
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
          <BarChart3 className="size-6" aria-hidden="true" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">No responses yet</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {status === 'draft'
              ? 'Publish your form in the Build tab, then share its link or QR code. Charts appear here as answers come in.'
              : 'Share your form link or QR code with customers. Charts and AI insights appear here as answers come in.'}
          </p>
        </div>
        {url && status !== 'draft' && (
          <div className="flex w-full max-w-md flex-col gap-2 sm:flex-row">
            <code className="flex-1 truncate rounded-md border bg-muted/40 px-3 py-2 text-left text-sm">{url}</code>
            <Button type="button" variant="outline" onClick={copy}>
              <Copy aria-hidden="true" />
              Copy link
            </Button>
          </div>
        )}
        {status === 'draft' && (
          <Button asChild variant="outline">
            <Link to="..">Go to Build</Link>
          </Button>
        )}
      </CardContent>
    </Card>
  )
}
