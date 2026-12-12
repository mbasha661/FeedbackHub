import { NavLink } from 'react-router-dom'
import { LayoutDashboard, List, LogOut } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAdminSession } from '@/hooks/useAdmin'
import { cn } from '@/lib/utils'

const links = [
  { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/admin/forms', label: 'Forms', icon: List, end: false },
] as const

/** Dashboard / Forms switch plus Logout. Must be rendered inside AdminKeyGate. */
export function AdminNav() {
  const { logout } = useAdminSession()
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b">
      <nav aria-label="Admin sections" className="flex gap-1">
        {links.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                '-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors',
                isActive ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
              )
            }
          >
            <Icon className="size-4" aria-hidden="true" />
            {label}
          </NavLink>
        ))}
      </nav>
      <Button type="button" variant="ghost" size="sm" onClick={logout} className="mb-1">
        <LogOut aria-hidden="true" />
        Log out
      </Button>
    </div>
  )
}
