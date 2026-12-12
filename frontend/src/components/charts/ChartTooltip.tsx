export interface ChartTooltipItem {
  name: string
  value: number
  swatchClassName?: string
}

interface ChartTooltipProps {
  active?: boolean
  title?: string
  items: ChartTooltipItem[]
}

/** Tooltip body for Recharts `content`, styled with Tailwind instead of inline styles. */
export function ChartTooltip({ active, title, items }: ChartTooltipProps) {
  if (!active || items.length === 0) return null
  return (
    <div className="min-w-32 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {title && <p className="mb-1 font-medium">{title}</p>}
      <ul className="space-y-0.5">
        {items.map((item) => (
          <li key={item.name} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              {item.swatchClassName && (
                <span aria-hidden="true" className={`size-2 rounded-full ${item.swatchClassName}`} />
              )}
              {item.name}
            </span>
            <span className="font-medium tabular-nums">{item.value.toLocaleString('en-US')}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
