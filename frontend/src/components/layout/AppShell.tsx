import { Link, Outlet } from 'react-router-dom'
import { MotionConfig } from 'framer-motion'
import { MessageSquareText } from 'lucide-react'

/** Top-level layout: header with product name + content area. */
export function AppShell() {
  return (
    // MotionConfig lives here (not in App) so the public respondent pages never load framer-motion.
    <MotionConfig reducedMotion="user">
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur supports-[backdrop-filter]:bg-background/60">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="flex items-center gap-2 rounded-md font-semibold tracking-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <MessageSquareText className="size-4" aria-hidden="true" />
            </span>
            FeedbackHub
          </Link>
          <nav aria-label="Main" className="flex items-center gap-4 text-sm text-muted-foreground">
            <Link to="/" className="transition-colors hover:text-foreground">
              My forms
            </Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t py-6 text-center text-xs text-muted-foreground">
        FeedbackHub. Customer feedback via links & QR codes, scored by AI. No accounts.
      </footer>
    </div>
    </MotionConfig>
  )
}
