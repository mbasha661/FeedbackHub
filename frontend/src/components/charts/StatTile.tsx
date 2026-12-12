import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'

interface StatTileProps {
  label: string
  value: ReactNode
  /** Small supporting line under the value */
  hint?: ReactNode
  icon?: LucideIcon
  className?: string
}

/** A single headline number: label · value · optional hint. */
export function StatTile({ label, value, hint, icon: Icon, className }: StatTileProps) {
  return (
    <Card className={cn('gap-1 px-5 py-4', className)}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{label}</p>
        {Icon && <Icon className="size-4 text-muted-foreground" aria-hidden="true" />}
      </div>
      <p className="text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </Card>
  )
}

export function StatTileSkeleton() {
  return (
    <Card className="gap-2 px-5 py-4" aria-hidden="true">
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-7 w-16" />
      <Skeleton className="h-3 w-20" />
    </Card>
  )
}

/** Responsive 2/4-column grid for stat tiles. */
export function StatTileGrid({ children, label }: { children: ReactNode; label: string }) {
  return (
    <section aria-label={label} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {children}
    </section>
  )
}
