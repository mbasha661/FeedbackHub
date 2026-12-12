import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

interface PageWrapperProps {
  children: ReactNode
  className?: string
  /** Optional page heading */
  title?: string
  description?: string
  /** Right-aligned header content (buttons etc.) */
  actions?: ReactNode
  /** Constrain width; defaults to "lg" */
  size?: 'sm' | 'md' | 'lg' | 'full'
}

const sizeClass: Record<NonNullable<PageWrapperProps['size']>, string> = {
  sm: 'max-w-2xl',
  md: 'max-w-4xl',
  lg: 'max-w-6xl',
  full: 'max-w-none',
}

/** Page container with a subtle fade-in and optional header. */
export function PageWrapper({ children, className, title, description, actions, size = 'lg' }: PageWrapperProps) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: 'easeOut' }}
      className={cn('mx-auto w-full px-4 py-8 sm:px-6', sizeClass[size], className)}
    >
      {(title ?? actions) && (
        <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            {title && <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">{title}</h1>}
            {description && <p className="text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </motion.div>
  )
}
