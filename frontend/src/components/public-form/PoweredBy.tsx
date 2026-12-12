import { MessageSquareText } from 'lucide-react'

/** Minimal branding under public forms. */
export function PoweredBy() {
  return (
    <p className="mt-10 flex items-center justify-center gap-1.5 text-xs text-muted-foreground">
      <MessageSquareText className="size-3.5" aria-hidden="true" />
      Powered by <span className="font-medium text-foreground/80">FeedbackHub</span>
    </p>
  )
}
