import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CopyPlus, Eye, Loader2, Lock, ShieldAlert, MoreHorizontal, Rocket, Share2, Trash2, Unlock } from 'lucide-react'
import { toast } from 'sonner'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { GradientButton } from '@/components/ui/gradient-button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useCloseForm, useDeleteForm, useDuplicateForm, usePublishForm } from '@/hooks/useForms'
import type { Form } from '@/types/api'
import { FormStatusBadge } from './FormStatusBadge'

type ConfirmKind = 'publish' | 'close' | 'reopen' | 'duplicate' | 'delete'

interface PublishBarProps {
  form: Form
  token: string
  /** Open the share dialog */
  onShare: () => void
}

/** Location state the builder reads to show the manage link of a just-duplicated form. */
export interface BuilderLocationState {
  showManageLink?: boolean
}

const CONFIRM_COPY: Record<ConfirmKind, { title: string; description: (form: Form) => string; action: string }> = {
  publish: {
    title: 'Publish this form?',
    description: () => 'Anyone with the public link or QR code will be able to respond. You can keep editing afterwards.',
    action: 'Publish',
  },
  reopen: {
    title: 'Reopen this form?',
    description: () => 'The public link and QR code will accept responses again.',
    action: 'Reopen',
  },
  close: {
    title: 'Close this form?',
    description: () => 'New responses will be rejected. Existing responses and insights stay available, and you can reopen it any time.',
    action: 'Close form',
  },
  duplicate: {
    title: 'Duplicate this form?',
    description: () => 'You get a new draft with the same questions, a new public link and its own manage link. Responses are not copied.',
    action: 'Duplicate',
  },
  delete: {
    title: 'Delete this form permanently?',
    description: (form) =>
      `"${form.title}" and all ${form.responseCount.toLocaleString()} of its responses will be deleted. This cannot be undone.`,
    action: 'Delete forever',
  },
}

/** Status + lifecycle actions for the builder: Publish / Close / Reopen / Share / Preview / Duplicate / Delete. */
export function PublishBar({ form, token, onShare }: PublishBarProps) {
  const navigate = useNavigate()
  const [confirm, setConfirm] = useState<ConfirmKind | null>(null)
  const publish = usePublishForm(form.id, token)
  const close = useCloseForm(form.id, token)
  const duplicate = useDuplicateForm(form.id, token)
  const remove = useDeleteForm(form.id, token)

  const busy = publish.isPending || close.isPending || duplicate.isPending || remove.isPending
  const noQuestions = form.questions.length === 0
  const locked = form.adminLocked && form.status !== 'published'

  const runConfirmed = (kind: ConfirmKind) => {
    setConfirm(null)
    switch (kind) {
      case 'publish':
      case 'reopen':
        publish.mutate(undefined, {
          onSuccess: () => {
            toast.success(kind === 'publish' ? 'Your form is live' : 'Form reopened')
            onShare()
          },
        })
        break
      case 'close':
        close.mutate(undefined, { onSuccess: () => toast.success('Form closed. It no longer accepts responses.') })
        break
      case 'duplicate':
        duplicate.mutate(undefined, {
          onSuccess: (created) => {
            toast.success('Copy created and saved to My forms')
            const state: BuilderLocationState = { showManageLink: true }
            navigate(`/manage/${encodeURIComponent(created.form.id)}`, { state })
          },
        })
        break
      case 'delete':
        remove.mutate(undefined, {
          onSuccess: () => {
            toast.success('Form deleted')
            navigate('/', { replace: true })
          },
        })
        break
    }
  }

  const primary = (() => {
    if (form.status === 'published') {
      return (
        <Button type="button" variant="outline" onClick={() => setConfirm('close')} disabled={busy}>
          {close.isPending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Lock aria-hidden="true" />}
          Close
        </Button>
      )
    }
    const kind: ConfirmKind = form.status === 'closed' ? 'reopen' : 'publish'
    const button = (
      <GradientButton type="button" onClick={() => setConfirm(kind)} disabled={busy || noQuestions || locked}>
        {publish.isPending ? (
          <Loader2 className="animate-spin" aria-hidden="true" />
        ) : kind === 'reopen' ? (
          <Unlock aria-hidden="true" />
        ) : (
          <Rocket aria-hidden="true" />
        )}
        {kind === 'reopen' ? 'Reopen' : 'Publish'}
      </GradientButton>
    )
    if (!noQuestions && !locked) return button
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          {/* Wrapper so the tooltip works on a disabled button */}
          <span tabIndex={0} className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
            {button}
          </span>
        </TooltipTrigger>
        <TooltipContent>{locked ? 'Closed by an administrator' : 'Add at least one question to publish'}</TooltipContent>
      </Tooltip>
    )
  })()

  const copy = confirm ? CONFIRM_COPY[confirm] : null

  return (
    <>
    {locked && (
      <div
        role="status"
        className="mt-4 flex items-start gap-2 rounded-lg border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-100"
      >
        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <p>
          <span className="font-medium">This form was closed by an administrator.</span> It can&apos;t be published or
          reopened until an administrator unlocks it. Your responses and insights are still available.
        </p>
      </div>
    )}
    <div className="sticky top-14 z-30 -mx-4 border-b bg-background/85 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          <FormStatusBadge status={form.status} />
          <p className="min-w-0 truncate text-sm text-muted-foreground">
            <span className="font-medium text-foreground">{form.responseCount.toLocaleString()}</span>{' '}
            {form.responseCount === 1 ? 'response' : 'responses'}
            {form.status === 'published' && <span className="hidden sm:inline"> · edits go live immediately</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="ghost">
            <Link to="preview">
              <Eye aria-hidden="true" />
              Preview
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={onShare}>
            <Share2 aria-hidden="true" />
            Share
          </Button>
          {primary}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type="button" variant="ghost" size="icon" aria-label="More form actions" disabled={busy}>
                {duplicate.isPending || remove.isPending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <MoreHorizontal aria-hidden="true" />
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setConfirm('duplicate')}>
                <CopyPlus aria-hidden="true" />
                Duplicate
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setConfirm('delete')}>
                <Trash2 aria-hidden="true" />
                Delete form
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          {copy && confirm && (
            <>
              <AlertDialogHeader>
                <AlertDialogTitle>{copy.title}</AlertDialogTitle>
                <AlertDialogDescription>{copy.description(form)}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant={confirm === 'delete' ? 'destructive' : 'default'}
                  onClick={() => runConfirmed(confirm)}
                >
                  {copy.action}
                </AlertDialogAction>
              </AlertDialogFooter>
            </>
          )}
        </AlertDialogContent>
      </AlertDialog>
    </div>
    </>
  )
}
