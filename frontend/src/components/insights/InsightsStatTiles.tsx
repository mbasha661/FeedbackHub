import { Clock, MessageSquare, Smile, Star } from 'lucide-react'
import { StatTile, StatTileGrid } from '@/components/charts/StatTile'
import { formatCount, formatDateTime, formatPercent, formatRelative, percentOf } from '@/components/charts/format'
import type { Insights } from '@/types'
import { averageRating } from './insightsMath'

/** Total responses · last response · average rating · % positive (when sentiment is on). */
export function InsightsStatTiles({ insights }: { insights: Insights }) {
  const avg = averageRating(insights)
  const { counts, enabled } = insights.sentiment
  const analyzed = counts.positive + counts.neutral + counts.negative

  return (
    <StatTileGrid label="Key numbers">
      <StatTile label="Total responses" value={formatCount(insights.totalResponses)} icon={MessageSquare} />
      <StatTile
        label="Last response"
        icon={Clock}
        value={
          insights.lastResponseAt ? (
            <time dateTime={insights.lastResponseAt} title={formatDateTime(insights.lastResponseAt)}>
              {formatRelative(insights.lastResponseAt)}
            </time>
          ) : (
            '—'
          )
        }
        hint={insights.firstResponseAt ? `First ${formatRelative(insights.firstResponseAt)}` : undefined}
      />
      <StatTile
        label="Average rating"
        icon={Star}
        value={avg === null ? '—' : `${avg.toFixed(1)} / 5`}
        hint={avg === null ? 'No rating questions answered' : 'Across all rating questions'}
      />
      {enabled && (
        <StatTile
          label="Positive"
          icon={Smile}
          value={analyzed > 0 ? formatPercent(percentOf(counts.positive, analyzed)) : '—'}
          hint={analyzed > 0 ? `of ${formatCount(analyzed)} analyzed answers` : 'No answers analyzed yet'}
        />
      )}
    </StatTileGrid>
  )
}
