import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { AdminKeyGate } from '@/components/admin/AdminKeyGate'
import { AdminNav } from '@/components/admin/AdminNav'
import { AdminStatTiles } from '@/components/admin/AdminStatTiles'
import { Button } from '@/components/ui/button'
import { useAdminSession, useAdminStats } from '@/hooks/useAdmin'
import { getErrorMessage } from '@/services/api'

function AdminDashboard() {
  const { adminKey } = useAdminSession()
  const stats = useAdminStats(adminKey)
  return (
    <>
      <AdminNav />
      <div className="space-y-6">
        {stats.isError ? (
          <p role="alert" className="text-sm text-destructive">
            {getErrorMessage(stats.error)}
          </p>
        ) : (
          <AdminStatTiles stats={stats.data} />
        )}
        <Button asChild variant="outline">
          <Link to="/admin/forms">
            Manage all forms
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    </>
  )
}

/** /admin: key gate + platform statistics. */
export default function AdminDashboardPage() {
  return (
    <PageWrapper title="Admin" description="Platform statistics.">
      <AdminKeyGate>
        <AdminDashboard />
      </AdminKeyGate>
    </PageWrapper>
  )
}
