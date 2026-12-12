import { Info } from 'lucide-react'

/** Subtle notice shown when the backend has AI sentiment disabled. */
export function SentimentOffNotice() {
  return (
    <p
      role="note"
      className="flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm text-muted-foreground"
    >
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>
        AI sentiment analysis is off (set <code className="rounded bg-muted px-1 font-mono text-xs">OPENAI_API_KEY</code>).
      </span>
    </p>
  )
}
