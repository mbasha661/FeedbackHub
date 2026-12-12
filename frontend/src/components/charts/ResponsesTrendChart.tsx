import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartTooltip } from './ChartTooltip'
import { SrDataTable } from './SrDataTable'
import { formatCount, formatDay } from './format'

interface ResponsesTrendChartProps {
  daily: { date: string; count: number }[]
}

const AXIS_TICK = { fontSize: 12, fill: 'var(--muted-foreground)' }

/** Responses per day over the last 30 days (single series, so no legend). */
export function ResponsesTrendChart({ daily }: ResponsesTrendChartProps) {
  const total = daily.reduce((sum, d) => sum + d.count, 0)
  const peak = daily.reduce<{ date: string; count: number } | null>(
    (best, d) => (best === null || d.count > best.count ? d : best),
    null,
  )
  const summary =
    total === 0
      ? 'No responses in the last 30 days.'
      : `${formatCount(total)} responses in the last 30 days. Busiest day: ${formatDay(peak?.date ?? '')} with ${formatCount(peak?.count ?? 0)}.`

  return (
    <Card className="gap-4">
      <CardHeader>
        <CardTitle id="responses-trend-title">Responses per day</CardTitle>
        <CardDescription>Last 30 days</CardDescription>
      </CardHeader>
      <CardContent>
        <figure aria-labelledby="responses-trend-title" aria-describedby="responses-trend-summary">
          <div className="h-56 w-full" role="img" aria-label={`Line chart. ${summary}`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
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
                      items={(payload ?? []).map((p) => ({
                        name: 'Responses',
                        value: Number(p.value ?? 0),
                        swatchClassName: 'bg-primary',
                      }))}
                    />
                  )}
                />
                <Line
                  type="monotone"
                  dataKey="count"
                  name="Responses"
                  stroke="var(--primary)"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  dot={false}
                  activeDot={{ r: 5, stroke: 'var(--card)', strokeWidth: 2, fill: 'var(--primary)' }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <figcaption id="responses-trend-summary" className="mt-2 text-xs text-muted-foreground">
            {summary}
          </figcaption>
          <SrDataTable
            caption="Responses per day, last 30 days"
            columns={['Date', 'Responses']}
            rows={daily.map((d) => [formatDay(d.date), d.count])}
          />
        </figure>
      </CardContent>
    </Card>
  )
}
