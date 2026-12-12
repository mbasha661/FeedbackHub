import { Link, NavLink, Outlet } from 'react-router-dom'
import { BarChart3, Hammer, Inbox, KeyRound } from 'lucide-react'
import { useManageToken } from '@/hooks/useManageToken'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { PageLoader } from './PageLoader'
import { PageWrapper } from './PageWrapper'

/** Context passed to nested manage pages via `useOutletContext<ManageOutletContext>()`. */
export interface ManageOutletContext {
  formId: string
  token: string
}

const tabs = [
  { to: '', label: 'Build', icon: Hammer, end: true },
  { to: 'responses', label: 'Responses', icon: Inbox, end: false },
  { to: 'insights', label: 'Insights', icon: BarChart3, end: false },
] as const

/** Layout for `/manage/:id/*`: tabs (Build · Responses · Insights) + nested route outlet. */
export function ManageLayout() {
  const { token, formId, verifying, invalidLink } = useManageToken()

  if (verifying) return <PageLoader />

  if (!formId || !token) {
    return (
      <PageWrapper size="sm">
        <Card>
          <CardHeader>
            <div className="mb-2 flex size-10 items-center justify-center rounded-full bg-accent text-accent-foreground">
              <KeyRound className="size-5" aria-hidden="true" />
            </div>
            <CardTitle>{invalidLink ? 'This manage link is not valid' : 'Manage link required'}</CardTitle>
            <CardDescription>
              {invalidLink
                ? 'The link may be incomplete or out of date. Check that you copied the whole manage link.'
                : 'To edit this form, open the secret manage link you saved when you created it. The link is only stored in the browser where it was opened.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link to="/">Back to my forms</Link>
            </Button>
          </CardContent>
        </Card>
      </PageWrapper>
    )
  }

  const context: ManageOutletContext = { formId, token }

  return (
    <div>
      <div className="border-b bg-muted/30">
        <nav aria-label="Form sections" className="mx-auto flex w-full max-w-6xl gap-1 overflow-x-auto px-4 sm:px-6">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={label}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  '-mb-px flex items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium whitespace-nowrap transition-colors',
                  isActive
                    ? 'border-primary text-foreground'
                    : 'border-transparent text-muted-foreground hover:text-foreground',
                )
              }
            >
              <Icon className="size-4" aria-hidden="true" />
              {label}
            </NavLink>
          ))}
        </nav>
      </div>
      <Outlet context={context} />
    </div>
  )
}
