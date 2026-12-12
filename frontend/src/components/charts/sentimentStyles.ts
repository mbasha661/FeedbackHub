import { Frown, Meh, Smile } from 'lucide-react'
import type { Sentiment } from '@/types'

/**
 * Text labels, icons and Tailwind classes per sentiment. Chart marks use SENTIMENT_COLORS
 * (CSS variables); these classes reference the same palette steps so swatches always match
 * the charts (and make sure Tailwind emits those variables).
 */
export const SENTIMENT_META: Record<
  Sentiment,
  { label: string; Icon: typeof Smile; swatch: string; fill: string; chip: string }
> = {
  positive: {
    label: 'Positive',
    Icon: Smile,
    swatch: 'bg-emerald-500',
    fill: 'fill-emerald-500',
    chip: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  },
  neutral: {
    label: 'Neutral',
    Icon: Meh,
    swatch: 'bg-slate-400',
    fill: 'fill-slate-400',
    chip: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200',
  },
  negative: {
    label: 'Negative',
    Icon: Frown,
    swatch: 'bg-rose-500',
    fill: 'fill-rose-500',
    chip: 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-200',
  },
}
