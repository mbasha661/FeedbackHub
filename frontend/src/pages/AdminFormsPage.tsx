import { PageWrapper } from '@/components/layout/PageWrapper'
import { AdminFormsTable } from '@/components/admin/AdminFormsTable'
import { AdminKeyGate } from '@/components/admin/AdminKeyGate'
import { AdminNav } from '@/components/admin/AdminNav'

/** /admin/forms: search, filter, close or delete any form. */
export default function AdminFormsPage() {
  return (
    <PageWrapper title="All forms" description="Search, close or delete any form.">
      <AdminKeyGate>
        <AdminNav />
        <AdminFormsTable />
      </AdminKeyGate>
    </PageWrapper>
  )
}
