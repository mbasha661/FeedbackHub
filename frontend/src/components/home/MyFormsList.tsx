import { useCallback, useEffect, useState } from 'react'
import { ClipboardList, KeyRound } from 'lucide-react'
import { toast } from 'sonner'
import { AnimatedList } from '@/components/ui/animated-list'
import { listMyForms, MY_FORMS_STORAGE_KEY, removeMyForm, type MyFormEntry } from '@/lib/myForms'
import { CreateFormDialog } from './CreateFormDialog'
import { FormCard } from './FormCard'

/** The forms saved in this browser ("My forms" in localStorage), each loaded live. */
export function MyFormsList() {
  const [entries, setEntries] = useState<MyFormEntry[]>(() => listMyForms())

  // Keep in sync with other tabs (e.g. a manage link opened elsewhere)
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === MY_FORMS_STORAGE_KEY) setEntries(listMyForms())
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const handleRemove = useCallback((id: string) => {
    removeMyForm(id)
    setEntries(listMyForms())
    toast.success('Removed from your list')
  }, [])

  return (
    <section aria-labelledby="my-forms-heading" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h2 id="my-forms-heading" className="text-xl font-semibold tracking-tight">
            My forms
          </h2>
          <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
            <KeyRound className="size-3.5" aria-hidden="true" />
            Saved in this browser only. Keep your manage links to open them elsewhere.
          </p>
        </div>
        {entries.length > 0 && <span className="text-sm text-muted-foreground">{entries.length} saved</span>}
      </div>

      {entries.length === 0 ? (
        <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed bg-muted/20 px-6 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <ClipboardList className="size-6" aria-hidden="true" />
          </span>
          <div className="max-w-sm space-y-1">
            <h3 className="font-semibold">No forms yet</h3>
            <p className="text-sm text-muted-foreground">
              Create your first feedback form in under a minute. Start from a template like "Restaurant
              feedback" and print its QR code.
            </p>
          </div>
          <CreateFormDialog />
        </div>
      ) : (
        <AnimatedList className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" itemClassName="h-full">
          {entries.map((entry) => (
            <FormCard key={entry.id} entry={entry} onRemove={handleRemove} />
          ))}
        </AnimatedList>
      )}
    </section>
  )
}
