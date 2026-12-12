import { SearchX } from 'lucide-react'

/** Friendly 404 for unknown or unpublished form links. */
export function FormNotFound() {
  return (
    <section aria-labelledby="form-not-found-title" className="rounded-xl border bg-card px-6 py-12 text-center shadow-xs">
      <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <SearchX className="size-6" aria-hidden="true" />
      </div>
      <h1 id="form-not-found-title" className="text-xl font-semibold tracking-tight">
        Form not found
      </h1>
      <p className="mx-auto mt-2 max-w-md text-muted-foreground">
        This link doesn&apos;t point to an open form. It may have been mistyped, or the form isn&apos;t published
        yet. Please check the link or QR code you were given.
      </p>
    </section>
  )
}
