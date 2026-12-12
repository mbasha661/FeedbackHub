import { CalendarClock, FileText, Globe, MessageSquare } from 'lucide-react'
import { StatTile, StatTileGrid, StatTileSkeleton } from '@/components/charts/StatTile'
import { formatCount, formatPercent, percentOf } from '@/components/charts/format'
import type { AdminStats } from '@/types'

/** Platform-wide numbers for the admin dashboard. */
export function AdminStatTiles({ stats }: { stats: AdminStats | undefined }) {
  if (!stats) {
    return (
      <StatTileGrid label="Loading platform statistics">
        {[0, 1, 2, 3].map((i) => (
          <StatTileSkeleton key={i} />
        ))}
      </StatTileGrid>
    )
  }
  return (
    <StatTileGrid label="Platform statistics">
      <StatTile label="Total forms" value={formatCount(stats.totalForms)} icon={FileText} />
      <StatTile
        label="Published forms"
        value={formatCount(stats.publishedForms)}
        icon={Globe}
        hint={stats.totalForms > 0 ? `${formatPercent(percentOf(stats.publishedForms, stats.totalForms))} of all forms` : undefined}
      />
      <StatTile label="Total responses" value={formatCount(stats.totalResponses)} icon={MessageSquare} />
      <StatTile label="Responses, last 7 days" value={formatCount(stats.responsesLast7Days)} icon={CalendarClock} />
    </StatTileGrid>
  )
}
