import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SENTIMENT_COLORS, SENTIMENT_ORDER } from '@/lib/sentiment'
import type { Sentiment, SentimentInsights } from '@/types'
import { ChartTooltip } from './ChartTooltip'
import { SrDataTable } from './SrDataTable'
import { formatCount, formatDay } from './format'
import { SENTIMENT_META } from './sentimentStyles'

interface SentimentTrendChartProps {
  daily: SentimentInsights['daily']
}

const AXIS_TICK = { fontSize: 12, fill: 'var(--muted-foreground)' }

function isSentiment(value: unknown): value is Sentiment {
  return typeof value === 'string' && (SENTIMENT_ORDER as string[]).includes(value)
}

/** Analyzed answers per day, stacked by sentiment (last 30 days). */
export function SentimentTrendChart({ daily }: SentimentTrendChartProps) {
  const totals = SENTIMENT_ORDER.map((s) => ({ key: s, total: daily.reduce((sum, d) => sum + d[s], 0) }))
  const summary = `Last 30 days: ${totals
    .map((t) => `${SENTIMENT_META[t.key].label.toLowerCase()} ${formatCount(t.total)}`)
    .join(', ')}.`

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle id="sentiment-trend-title">Sentiment per day</CardTitle>
        <CardDescription>Analyzed written answers, last 30 days</CardDescription>
      </CardHeader>
      <CardContent>
        <figure aria-labelledby="sentiment-trend-title" aria-describedby="sentiment-trend-summary">
          <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
            {SENTIMENT_ORDER.map((s) => (
              <li key={s} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2.5 rounded-sm ${SENTIMENT_META[s].swatch}`} />
                {SENTIMENT_META[s].label}
              </li>
            ))}
          </ul>
          <div className="h-56 w-full" role="img" aria-label={`Stacked area chart. ${summary}`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={daily} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                <CartesianGrid vertical={false} stroke="var(--border)" />
                <XAxis
                  dataKey="date"
                  tickFormatter={formatDay}
                  tick={AXIS_TICK}
                  tickLine={false}
                  axisLine={{ stroke: 'var(--border)' }}
                  minTickGap={24}
                />
                <YAxis allowDecimals={false} tick={AXIS_TICK} tickLine={false} axisLine={false} width={40} />
                <Tooltip
                  cursor={{ stroke: 'var(--muted-foreground)', strokeWidth: 1 }}
                  content={({ active, payload, label }) => (
                    <ChartTooltip
                      active={active}
                      title={typeof label === 'string' ? formatDay(label) : undefined}
                      items={(payload ?? [])
                        .filter((p) => isSentiment(p.dataKey))
                        .map((p) => {
                          const key = p.dataKey as Sentiment
                          return {
                            name: SENTIMENT_META[key].label,
                            value: Number(p.value ?? 0),
                            swatchClassName: SENTIMENT_META[key].swatch,
                          }
                        })}
                    />
                  )}
                />
                {SENTIMENT_ORDER.map((s) => (
                  <Area
                    key={s}
                    type="monotone"
                    dataKey={s}
                    name={SENTIMENT_META[s].label}
                    stackId="sentiment"
                    stroke={SENTIMENT_COLORS[s]}
                    strokeWidth={2}
                    fill={SENTIMENT_COLORS[s]}
                    fillOpacity={0.25}
                    isAnimationActive={false}
                  />
                ))}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <figcaption id="sentiment-trend-summary" className="mt-2 text-xs text-muted-foreground">
            {summary}
          </figcaption>
          <SrDataTable
            caption="Analyzed answers per day by sentiment"
            columns={['Date', 'Positive', 'Neutral', 'Negative']}
            rows={daily.map((d) => [formatDay(d.date), d.positive, d.neutral, d.negative])}
          />
        </figure>
      </CardContent>
    </Card>
  )
}
