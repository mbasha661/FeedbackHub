import { useEffect, useId, useState } from 'react'
import { toast } from 'sonner'
import { ChevronLeft, ChevronRight, ExternalLink, Lock, LockOpen, Search, Trash2 } from 'lucide-react'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatCount, formatDate } from '@/components/charts/format'
import {
  useAdminCloseForm,
  useAdminUnlockForm,
  useAdminDeleteForm,
  useAdminForms,
  useAdminSession,
  type AdminFormsParams,
} from '@/hooks/useAdmin'
import { getErrorMessage, isApiRequestError, publicFormUrl } from '@/services/api'
import { cn } from '@/lib/utils'
import type { AdminFormRow, FormStatus } from '@/types'

const PAGE_SIZE = 20
const SEARCH_DEBOUNCE_MS = 300

const STATUS_OPTIONS: { value: AdminFormsParams['status']; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'draft', label: 'Draft' },
  { value: 'published', label: 'Published' },
  { value: 'closed', label: 'Closed' },
]

const STATUS_BADGE: Record<FormStatus, string> = {
  draft: 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200',
  published: 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200',
  closed: 'border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-100',
}

function useDebouncedValue<T>(value: T, delay: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

function isStatusFilter(value: string): value is AdminFormsParams['status'] {
  return STATUS_OPTIONS.some((o) => o.value === value)
}

/** Searchable, filterable, paginated list of every form with Close/Delete actions. */
export function AdminFormsTable() {
  const { adminKey, logout } = useAdminSession()
  const searchId = useId()
  const statusId = useId()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<AdminFormsParams['status']>('all')
  const debouncedSearch = useDebouncedValue(search, SEARCH_DEBOUNCE_MS)

  // Page resets to 1 whenever the (debounced) search or the status filter changes.
  const filterKey = `${debouncedSearch.trim()}|${status}`
  const [pageState, setPageState] = useState({ page: 1, filterKey })
  const page = pageState.filterKey === filterKey ? pageState.page : 1
  const setPage = (next: number) => setPageState({ page: next, filterKey })

  const params: AdminFormsParams = { q: debouncedSearch.trim(), status, page, pageSize: PAGE_SIZE }
  const formsQuery = useAdminForms(adminKey, params)
  const closeForm = useAdminCloseForm(adminKey)
  const deleteForm = useAdminDeleteForm(adminKey)
  const unlockForm = useAdminUnlockForm(adminKey)

  const data = formsQuery.data
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1
  const unauthorized = isApiRequestError(formsQuery.error) && formsQuery.error.status === 401

  const handleMutationError = (error: unknown) => {
    if (isApiRequestError(error) && error.status === 401) {
      toast.error('Your admin key is no longer valid.')
      logout()
      return
    }
    toast.error(getErrorMessage(error))
  }

  const onClose = (row: AdminFormRow) =>
    closeForm.mutate(row.id, {
      onSuccess: () => toast.success(`Closed “${row.title}”`),
      onError: handleMutationError,
    })

  const onUnlock = (row: AdminFormRow) =>
    unlockForm.mutate(row.id, {
      onSuccess: () => toast.success(`Unlocked “${row.title}”. Its owner can publish it again.`),
      onError: handleMutationError,
    })

  const onDelete = (row: AdminFormRow) =>
    deleteForm.mutate(row.id, {
      onSuccess: () => {
        toast.success(`Deleted “${row.title}”`)
        // Step back if the last row on this page was removed
        if (data && data.items.length === 1 && page > 1) setPage(page - 1)
      },
      onError: handleMutationError,
    })

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex-1 space-y-1.5">
          <Label htmlFor={searchId}>Search</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <Input
              id={searchId}
              type="search"
              placeholder="Title or slug"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={statusId}>Status</Label>
          <Select value={status} onValueChange={(v) => isStatusFilter(v) && setStatus(v)}>
            <SelectTrigger id={statusId} className="w-full sm:w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {formsQuery.isError && (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm">
          <span>{unauthorized ? 'Your admin key is no longer valid.' : getErrorMessage(formsQuery.error)}</span>
          {unauthorized ? (
            <Button type="button" size="sm" variant="outline" onClick={logout}>
              Sign in again
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" onClick={() => void formsQuery.refetch()}>
              Try again
            </Button>
          )}
        </div>
      )}

      <Card className="gap-0 overflow-hidden p-0">
        <div className="overflow-x-auto" aria-busy={formsQuery.isFetching}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Form</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Responses</TableHead>
                <TableHead>Created</TableHead>
                <TableHead className="text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody className={cn(formsQuery.isPlaceholderData && 'opacity-60')}>
              {formsQuery.isPending ? (
                Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i} aria-hidden="true">
                    <TableCell><Skeleton className="h-4 w-48" /></TableCell>
                    <TableCell><Skeleton className="h-5 w-16" /></TableCell>
                    <TableCell><Skeleton className="ml-auto h-4 w-8" /></TableCell>
                    <TableCell><Skeleton className="h-4 w-24" /></TableCell>
                    <TableCell><Skeleton className="ml-auto h-8 w-32" /></TableCell>
                  </TableRow>
                ))
              ) : !data || data.items.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={5} className="py-10 text-center text-sm text-muted-foreground">
                    {params.q || status !== 'all' ? 'No forms match these filters.' : 'No forms yet.'}
                  </TableCell>
                </TableRow>
              ) : (
                data.items.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="max-w-xs">
                      <a
                        href={publicFormUrl(row.slug)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex max-w-full items-center gap-1.5 font-medium hover:underline focus-visible:underline"
                      >
                        <span className="truncate">{row.title}</span>
                        <ExternalLink className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                        <span className="sr-only">(opens the public form in a new tab)</span>
                      </a>
                      <p className="font-mono text-xs text-muted-foreground">/f/{row.slug}</p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className={STATUS_BADGE[row.status]}>
                        {row.status[0].toUpperCase() + row.status.slice(1)}
                      </Badge>
                      {row.adminLocked && (
                        <Badge
                          variant="outline"
                          className="ml-1.5 border-red-300 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
                          title="Closed by an administrator: the owner cannot reopen it"
                        >
                          Locked
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatCount(row.responseCount)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      <time dateTime={row.createdAt}>{formatDate(row.createdAt)}</time>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        {row.adminLocked && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={unlockForm.isPending}
                            onClick={() => onUnlock(row)}
                            aria-label={`Unlock ${row.title}`}
                          >
                            <LockOpen aria-hidden="true" />
                            <span className="hidden sm:inline">Unlock</span>
                          </Button>
                        )}
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={row.status !== 'published' || closeForm.isPending}
                              aria-label={`Close ${row.title}`}
                            >
                              <Lock aria-hidden="true" />
                              <span className="hidden sm:inline">Close</span>
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Close this form?</AlertDialogTitle>
                              <AlertDialogDescription>
                                “{row.title}” will stop accepting responses and be locked: its owner cannot reopen it until you unlock it.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => onClose(row)}>Close form</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-destructive hover:text-destructive"
                              disabled={deleteForm.isPending}
                              aria-label={`Delete ${row.title}`}
                            >
                              <Trash2 aria-hidden="true" />
                              <span className="hidden sm:inline">Delete</span>
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Delete this form?</AlertDialogTitle>
                              <AlertDialogDescription>
                                “{row.title}” and all {formatCount(row.responseCount)} of its responses will be deleted
                                permanently. This cannot be undone.
                              </AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction variant="destructive" onClick={() => onDelete(row)}>
                                Delete form
                              </AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      </Card>

      {data && data.total > 0 && (
        <nav aria-label="Pagination" className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-muted-foreground" aria-live="polite">
            {formatCount(data.total)} {data.total === 1 ? 'form' : 'forms'} · page {page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPage(page - 1)}
              disabled={page <= 1 || formsQuery.isFetching}
            >
              <ChevronLeft aria-hidden="true" />
              Previous
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setPage(page + 1)}
              disabled={page >= totalPages || formsQuery.isFetching}
            >
              Next
              <ChevronRight aria-hidden="true" />
            </Button>
          </div>
        </nav>
      )}
    </div>
  )
}
