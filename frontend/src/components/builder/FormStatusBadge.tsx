import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { FormStatus } from '@/types/api'

const STATUS: Record<FormStatus, { label: string; className: string; dot: string }> = {
  draft: { label: 'Draft', className: 'border-border bg-muted text-muted-foreground', dot: 'bg-muted-foreground' },
  published: {
    label: 'Published',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300',
    dot: 'bg-emerald-500',
  },
  closed: {
    label: 'Closed',
    className: 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300',
    dot: 'bg-amber-500',
  },
}

interface FormStatusBadgeProps {
  status: FormStatus
  className?: string
}

/** Small coloured pill for a form's status (draft / published / closed). */
export function FormStatusBadge({ status, className }: FormStatusBadgeProps) {
  const meta = STATUS[status]
  return (
    <Badge variant="outline" className={cn(meta.className, className)}>
      <span className={cn('size-1.5 rounded-full', meta.dot)} aria-hidden="true" />
      {meta.label}
    </Badge>
  )
}
