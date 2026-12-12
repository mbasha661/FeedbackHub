import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface PlainPageWrapperProps {
  children: ReactNode
  className?: string
  size?: 'sm' | 'md' | 'lg'
}

const sizeClass: Record<NonNullable<PlainPageWrapperProps['size']>, string> = {
  sm: 'max-w-2xl',
  md: 'max-w-4xl',
  lg: 'max-w-6xl',
}

/**
 * Page container without framer-motion, for the public form/thanks pages so the respondent bundle
 * (often opened from a QR code on a phone) stays small. Uses a CSS fade-in instead.
 */
export function PlainPageWrapper({ children, className, size = 'sm' }: PlainPageWrapperProps) {
  return (
    <div
      className={cn(
        'mx-auto w-full px-4 py-8 sm:px-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300',
        sizeClass[size],
        className,
      )}
    >
      {children}
    </div>
  )
}
