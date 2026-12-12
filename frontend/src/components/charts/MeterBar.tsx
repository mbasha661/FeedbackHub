import { cn } from '@/lib/utils'

interface MeterBarProps {
  /** 0–100 */
  percent: number
  /** Tailwind fill class for the value, e.g. "fill-primary" */
  fillClassName?: string
  className?: string
}

/**
 * Thin horizontal bar drawn in SVG (width as an SVG attribute, so no inline styles).
 * Decorative: callers always render the number as text next to it.
 */
export function MeterBar({ percent, fillClassName = 'fill-primary', className }: MeterBarProps) {
  const width = Math.max(0, Math.min(100, percent))
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn('h-2 w-full overflow-hidden rounded-full', className)}
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
    >
      <rect x="0" y="0" width="100" height="8" className="fill-muted" />
      {width > 0 && <rect x="0" y="0" width={width} height="8" className={fillClassName} />}
    </svg>
  )
}

export interface StackSegment {
  key: string
  value: number
  fillClassName: string
}

/** Stacked 100% bar with 2px-equivalent surface gaps between segments. Decorative. */
export function StackedMeterBar({ segments, className }: { segments: StackSegment[]; className?: string }) {
  const total = segments.reduce((sum, s) => sum + s.value, 0)
  const visible = segments.filter((s) => s.value > 0)
  const gap = visible.length > 1 ? 0.8 : 0
  const usable = 100 - gap * (visible.length - 1)
  let x = 0
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={cn('h-2 w-full overflow-hidden rounded-full', className)}
      viewBox="0 0 100 8"
      preserveAspectRatio="none"
    >
      <rect x="0" y="0" width="100" height="8" className="fill-muted" />
      {total > 0 &&
        visible.map((segment) => {
          const width = (segment.value / total) * usable
          const rect = <rect key={segment.key} x={x} y="0" width={width} height="8" className={segment.fillClassName} />
          x += width + gap
          return rect
        })}
    </svg>
  )
}
