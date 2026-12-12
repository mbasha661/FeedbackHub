import { Lock } from 'lucide-react'

interface ClosedNoticeProps {
  title?: string
}

/** Shown instead of the form when it no longer accepts responses. */
export function ClosedNotice({ title }: ClosedNoticeProps) {
  return (
    <section
      aria-labelledby="closed-notice-title"
      className="rounded-xl border bg-card px-6 py-12 text-center shadow-xs"
    >
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <Lock className="size-6" aria-hidden="true" />
      </div>
      <h1 id="closed-notice-title" className="text-xl font-semibold tracking-tight break-words">
        {title ? `${title} is closed` : 'This form is closed'}
      </h1>
      <p className="mx-auto mt-2 max-w-md text-muted-foreground">
        This form is no longer accepting responses. Thanks for your interest!
      </p>
    </section>
  )
}
