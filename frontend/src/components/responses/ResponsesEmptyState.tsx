import { Link } from 'react-router-dom'
import { Copy, Inbox, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { publicFormUrl } from '@/services/api'
import type { FormStatus } from '@/types/api'

interface ResponsesEmptyStateProps {
  slug?: string
  status?: FormStatus
}

/** No responses yet: nudge the owner to share (or publish) the form. */
export function ResponsesEmptyState({ slug, status }: ResponsesEmptyStateProps) {
  const isDraft = status === 'draft'

  async function copyLink() {
    if (!slug) return
    try {
      await navigator.clipboard.writeText(publicFormUrl(slug))
      toast.success('Form link copied')
    } catch {
      toast.error('Could not copy the link. Copy it from the Build tab instead.')
    }
  }

  return (
    <section className="rounded-xl border border-dashed bg-card px-6 py-14 text-center">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-accent text-accent-foreground">
        <Inbox className="size-6" aria-hidden="true" />
      </div>
      <h2 className="text-lg font-semibold">No responses yet</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        {isDraft
          ? 'Publish your form, then share its link or QR code. Responses will show up here as they arrive.'
          : 'Share the form link or QR code with your customers. Responses will show up here as they arrive.'}
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        {slug && !isDraft && (
          <Button variant="outline" onClick={() => void copyLink()}>
            <Copy aria-hidden="true" />
            Copy form link
          </Button>
        )}
        <Button asChild>
          <Link to="..">
            <Share2 aria-hidden="true" />
            {isDraft ? 'Go to Build to publish' : 'Share from the Build tab'}
          </Link>
        </Button>
      </div>
    </section>
  )
}
