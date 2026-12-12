import type { ReactNode } from 'react'
import { ExternalLink, KeyRound, Link2, TriangleAlert } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import { manageFormUrl, publicFormUrl } from '@/services/api'
import type { Form } from '@/types/api'
import { CopyField } from './CopyField'
import { QrCodePanel } from './QrCodePanel'

export type ShareDialogForm = Pick<Form, 'id' | 'slug' | 'title' | 'status'>

interface ShareDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  form: ShareDialogForm
  manageToken: string
  /** "created": right after create/duplicate, the manage link comes first with a strong warning. */
  variant?: 'share' | 'created'
  /** Extra footer content (e.g. "Open the builder") */
  footer?: ReactNode
}

function ManageLinkSection({ formId, token, emphasized }: { formId: string; token: string; emphasized: boolean }) {
  return (
    <section aria-labelledby="manage-link-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <KeyRound className="size-4 text-primary" aria-hidden="true" />
        <h3 id="manage-link-heading" className="text-sm font-semibold">
          Secret manage link
        </h3>
      </div>
      <div
        role="note"
        className={
          emphasized
            ? 'flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200'
            : 'flex gap-3 rounded-lg border bg-muted/50 p-3 text-sm text-muted-foreground'
        }
      >
        <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          <strong className="font-semibold">Save this link, it's the only way back in.</strong> There are no
          accounts: anyone with this link can edit the form and read its responses, so keep it private and
          never print it.
        </p>
      </div>
      <CopyField label="Manage link" value={manageFormUrl(formId, token)} copiedMessage="Manage link copied. Keep it somewhere safe." />
    </section>
  )
}

function PublicLinkSection({ form }: { form: ShareDialogForm }) {
  const url = publicFormUrl(form.slug)
  const published = form.status === 'published'
  return (
    <section aria-labelledby="public-link-heading" className="space-y-3">
      <div className="flex items-center gap-2">
        <Link2 className="size-4 text-primary" aria-hidden="true" />
        <h3 id="public-link-heading" className="text-sm font-semibold">
          Public link
        </h3>
      </div>
      <CopyField label="Public form link" value={url} copiedMessage="Public link copied" />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {published
            ? 'Share this link or the QR code with your customers.'
            : 'This link starts accepting responses once the form is published.'}
        </p>
        {published && (
          <Button asChild variant="ghost" size="sm">
            <a href={url} target="_blank" rel="noopener noreferrer">
              <ExternalLink aria-hidden="true" />
              Open
            </a>
          </Button>
        )}
      </div>
      <QrCodePanel slug={form.slug} title={form.title} status={form.status} className="pt-2" />
    </section>
  )
}

/** Share a form: public link + QR code, and the secret manage link with a warning. */
export function ShareDialog({ open, onOpenChange, form, manageToken, variant = 'share', footer }: ShareDialogProps) {
  const created = variant === 'created'
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{created ? 'Your form is ready' : 'Share your form'}</DialogTitle>
          <DialogDescription>
            {created
              ? `"${form.title}" was created. Save the manage link below before you continue.`
              : `Send customers to "${form.title}" with a link or a printed QR code.`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-6">
          {created ? (
            <>
              <ManageLinkSection formId={form.id} token={manageToken} emphasized />
              <Separator />
              <PublicLinkSection form={form} />
            </>
          ) : (
            <>
              <PublicLinkSection form={form} />
              <Separator />
              <ManageLinkSection formId={form.id} token={manageToken} emphasized={false} />
            </>
          )}
        </div>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  )
}
