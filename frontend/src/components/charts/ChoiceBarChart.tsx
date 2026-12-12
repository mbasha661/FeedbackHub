import type { QuestionInsight } from '@/types'
import { MeterBar } from './MeterBar'
import { formatCount, formatPercent } from './format'

type ChoiceInsight = Extract<QuestionInsight, { type: 'multiple_choice' | 'checkboxes' | 'yes_no' }>

interface ChoiceBarChartProps {
  insight: ChoiceInsight
}

const YES_NO_LABELS: Record<string, string> = { yes: 'Yes', no: 'No' }

/**
 * Horizontal bars per option with count and percent as text (percent of people who answered).
 * Rendered as a list, so the numbers are readable by everyone; bars are decorative.
 */
export function ChoiceBarChart({ insight }: ChoiceBarChartProps) {
  const label = (option: string) => (insight.type === 'yes_no' ? (YES_NO_LABELS[option] ?? option) : option)
  const max = insight.options.reduce((m, o) => Math.max(m, o.count), 0)

  return (
    <div className="space-y-3">
      <ul className="space-y-3" aria-label="Answers per option">
        {insight.options.map((o) => (
          <li key={o.option} className="space-y-1">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words">{label(o.option)}</span>
              <span className="shrink-0 tabular-nums text-muted-foreground">
                <span className="font-medium text-foreground">{formatCount(o.count)}</span> · {formatPercent(o.percent)}
              </span>
            </div>
            <MeterBar
              percent={o.percent}
              fillClassName={o.count === max && max > 0 ? 'fill-primary' : 'fill-chart-3'}
            />
          </li>
        ))}
      </ul>
      {insight.type === 'checkboxes' && (
        <p className="text-xs text-muted-foreground">People could pick more than one option, so percentages can add up to more than 100%.</p>
      )}
    </div>
  )
}
