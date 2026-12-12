import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SENTIMENT_COLORS, SENTIMENT_ORDER } from '@/lib/sentiment'
import type { SentimentInsights } from '@/types'
import { ChartTooltip } from './ChartTooltip'
import { SrDataTable } from './SrDataTable'
import { formatCount, formatPercent, percentOf } from './format'
import { SENTIMENT_META } from './sentimentStyles'

interface SentimentDonutProps {
  sentiment: SentimentInsights
}

/** Share of positive / neutral / negative written answers, plus pending/failed counts. */
export function SentimentDonut({ sentiment }: SentimentDonutProps) {
  const total = SENTIMENT_ORDER.reduce((sum, s) => sum + sentiment.counts[s], 0)
  const data = SENTIMENT_ORDER.map((s) => ({
    key: s,
    name: SENTIMENT_META[s].label,
    value: sentiment.counts[s],
    percent: percentOf(sentiment.counts[s], total),
  }))
  const positiveShare = percentOf(sentiment.counts.positive, total)
  const summary =
    total === 0
      ? 'No written answers have been analyzed yet.'
      : data.map((d) => `${d.name} ${formatCount(d.value)} (${formatPercent(d.percent)})`).join(', ') + '.'

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle id="sentiment-donut-title">Sentiment of written answers</CardTitle>
        <CardDescription>{formatCount(total)} analyzed</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <figure aria-labelledby="sentiment-donut-title">
          {total === 0 ? (
            <p className="flex h-40 items-center justify-center rounded-lg border border-dashed text-center text-sm text-muted-foreground">
              {summary}
            </p>
          ) : (
            <div className="relative h-44 w-full" role="img" aria-label={`Donut chart. ${summary}`}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={data}
                    dataKey="value"
                    nameKey="name"
                    innerRadius="62%"
                    outerRadius="92%"
                    paddingAngle={data.filter((d) => d.value > 0).length > 1 ? 2 : 0}
                    stroke="var(--card)"
                    strokeWidth={2}
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    {data.map((d) => (
                      <Cell key={d.key} fill={SENTIMENT_COLORS[d.key]} />
                    ))}
                  </Pie>
                  <Tooltip
                    content={({ active, payload }) => (
                      <ChartTooltip
                        active={active}
                        items={(payload ?? []).map((p) => {
                          const key = SENTIMENT_ORDER.find((s) => SENTIMENT_META[s].label === p.name) ?? 'neutral'
                          return {
                            name: SENTIMENT_META[key].label,
                            value: Number(p.value ?? 0),
                            swatchClassName: SENTIMENT_META[key].swatch,
                          }
                        })}
                      />
                    )}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-2xl font-semibold tabular-nums">{formatPercent(positiveShare)}</span>
                <span className="text-xs text-muted-foreground">positive</span>
              </div>
            </div>
          )}
          <ul className="mt-4 space-y-1.5 text-sm" aria-label="Sentiment breakdown">
            {data.map((d) => (
              <li key={d.key} className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span aria-hidden="true" className={`size-2.5 rounded-full ${SENTIMENT_META[d.key].swatch}`} />
                  {d.name}
                </span>
                <span className="tabular-nums text-muted-foreground">
                  <span className="font-medium text-foreground">{formatCount(d.value)}</span> · {formatPercent(d.percent)}
                </span>
              </li>
            ))}
          </ul>
          <SrDataTable
            caption="Sentiment counts"
            columns={['Sentiment', 'Answers', 'Percent']}
            rows={data.map((d) => [d.name, d.value, formatPercent(d.percent)])}
          />
        </figure>
        {(sentiment.pending > 0 || sentiment.failed > 0) && (
          <p className="flex flex-wrap gap-x-3 text-xs text-muted-foreground" aria-live="polite">
            {sentiment.pending > 0 && <span>{formatCount(sentiment.pending)} pending</span>}
            {sentiment.failed > 0 && <span>{formatCount(sentiment.failed)} failed</span>}
          </p>
        )}
      </CardContent>
    </Card>
  )
}
