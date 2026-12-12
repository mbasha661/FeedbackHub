/** Formatting helpers shared by the insights and admin components. */

const numberFormat = new Intl.NumberFormat('en-US')
const compactFormat = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
const relativeFormat = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })
const shortDate = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' })
const fullDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' })
const fullDateTime = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'short' })

/** 1,284 below 10,000; 12.9K above. */
export function formatCount(value: number): string {
  return Math.abs(value) < 10_000 ? numberFormat.format(value) : compactFormat.format(value)
}

export function formatPercent(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`
}

/** Share of `part` in `total` as 0–100 (0 when total is 0). */
export function percentOf(part: number, total: number): number {
  return total > 0 ? (part / total) * 100 : 0
}

/** Parse an API day bucket ("YYYY-MM-DD") as a local date. */
export function parseDay(day: string): Date {
  return new Date(`${day.slice(0, 10)}T00:00:00`)
}

export function formatDay(day: string): string {
  return shortDate.format(parseDay(day))
}

export function formatDate(iso: string): string {
  return fullDate.format(new Date(iso))
}

export function formatDateTime(iso: string): string {
  return fullDateTime.format(new Date(iso))
}

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 31_536_000],
  ['month', 2_592_000],
  ['week', 604_800],
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
]

/** "3 hours ago", "yesterday", "just now". */
export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = (new Date(iso).getTime() - now.getTime()) / 1000
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size) return relativeFormat.format(Math.round(seconds / size), unit)
  }
  return 'just now'
}
