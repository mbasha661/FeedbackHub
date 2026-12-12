import { Outlet } from 'react-router-dom'

/**
 * Minimal layout for respondent-facing pages (/f/:slug). Customers often arrive by scanning a QR
 * code on a phone, so there is no app header/nav — the page itself shows the
 * "Powered by FeedbackHub" footer.
 */
export function PublicShell() {
  return (
    <div className="flex min-h-svh flex-col bg-muted/30 text-foreground">
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  )
}
