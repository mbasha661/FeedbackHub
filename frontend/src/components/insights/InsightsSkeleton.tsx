import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { StatTileGrid, StatTileSkeleton } from '@/components/charts/StatTile'

/** Loading placeholder that mirrors the insights layout. */
export function InsightsSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading insights">
      <StatTileGrid label="Loading key numbers">
        {[0, 1, 2, 3].map((i) => (
          <StatTileSkeleton key={i} />
        ))}
      </StatTileGrid>
      <div className="grid gap-6 lg:grid-cols-3">
        {[0, 1].map((i) => (
          <Card key={i} className={i === 0 ? 'lg:col-span-2' : undefined} aria-hidden="true">
            <CardHeader>
              <Skeleton className="h-5 w-40" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-56 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
      {[0, 1].map((i) => (
        <Card key={i} aria-hidden="true">
          <CardHeader>
            <Skeleton className="h-5 w-64" />
          </CardHeader>
          <CardContent className="space-y-3">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
          </CardContent>
        </Card>
      ))}
      <span className="sr-only">Loading insights…</span>
    </div>
  )
}
