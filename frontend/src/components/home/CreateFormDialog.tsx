import { useId, useState, type ReactNode } from 'react'
import { Controller, useForm as useHookForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Loader2, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { GradientButton } from '@/components/ui/gradient-button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { ShareDialog } from '@/components/share/ShareDialog'
import { useCreateForm } from '@/hooks/useForms'
import type { FormCreated, FormTemplate } from '@/types/api'
import { TemplatePicker } from './TemplatePicker'
import { DEFAULT_TEMPLATE } from './templates'

const TEMPLATE_IDS = ['blank', 'customer_review', 'restaurant', 'service', 'event'] as const satisfies readonly FormTemplate[]

const createFormSchema = z.object({
  title: z.string().trim().min(1, 'Give your form a title').max(200, 'Keep the title under 200 characters'),
  description: z.string().trim().max(2000, 'Keep the description under 2,000 characters'),
  template: z.enum(TEMPLATE_IDS),
})

type CreateFormValues = z.infer<typeof createFormSchema>

const DEFAULT_VALUES: CreateFormValues = { title: '', description: '', template: DEFAULT_TEMPLATE }

interface CreateFormDialogProps {
  /** Custom trigger; defaults to a "Create a form" gradient button. */
  trigger?: ReactNode
}

/**
 * "Create a form" flow: title + template -> POST /forms -> saved to "My forms" ->
 * share dialog with the manage link warning -> builder.
 */
export function CreateFormDialog({ trigger }: CreateFormDialogProps) {
  const navigate = useNavigate()
  const ids = useId()
  const [open, setOpen] = useState(false)
  const [created, setCreated] = useState<FormCreated | null>(null)
  const createForm = useCreateForm()

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useHookForm<CreateFormValues>({
    resolver: zodResolver(createFormSchema),
    defaultValues: DEFAULT_VALUES,
  })

  const onSubmit = handleSubmit((values) => {
    createForm.mutate(
      {
        title: values.title,
        description: values.description ? values.description : null,
        template: values.template,
      },
      {
        onSuccess: (result) => {
          toast.success('Form created')
          setOpen(false)
          reset(DEFAULT_VALUES)
          setCreated(result)
        },
      },
    )
  })

  const goToBuilder = () => {
    if (!created) return
    const id = created.form.id
    setCreated(null)
    navigate(`/manage/${encodeURIComponent(id)}`)
  }

  const titleId = `${ids}-title`
  const descriptionId = `${ids}-description`
  const templateLabelId = `${ids}-template`

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (createForm.isPending) return
          setOpen(next)
        }}
      >
        <DialogTrigger asChild>
          {trigger ?? (
            <GradientButton size="lg">
              <Plus aria-hidden="true" />
              Create a form
            </GradientButton>
          )}
        </DialogTrigger>
        <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
          <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-6">
            <DialogHeader>
              <DialogTitle>Create a feedback form</DialogTitle>
              <DialogDescription>
                Pick a starting point. You can add, edit and reorder questions afterwards.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
              <Label htmlFor={titleId}>Form title</Label>
              <Input
                id={titleId}
                placeholder="e.g. How was your visit to Café Luna?"
                autoComplete="off"
                maxLength={200}
                aria-invalid={errors.title ? true : undefined}
                aria-describedby={errors.title ? `${titleId}-error` : undefined}
                {...register('title')}
              />
              {errors.title && (
                <p id={`${titleId}-error`} className="text-sm text-destructive">
                  {errors.title.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor={descriptionId}>
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id={descriptionId}
                rows={2}
                placeholder="A short note shown to customers above the questions."
                maxLength={2000}
                aria-invalid={errors.description ? true : undefined}
                aria-describedby={errors.description ? `${descriptionId}-error` : undefined}
                {...register('description')}
              />
              {errors.description && (
                <p id={`${descriptionId}-error`} className="text-sm text-destructive">
                  {errors.description.message}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <p id={templateLabelId} className="text-sm font-medium">
                Template
              </p>
              <Controller
                control={control}
                name="template"
                render={({ field }) => (
                  <TemplatePicker
                    value={field.value}
                    onChange={field.onChange}
                    labelledBy={templateLabelId}
                    disabled={createForm.isPending}
                  />
                )}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={createForm.isPending}>
                Cancel
              </Button>
              <GradientButton type="submit" disabled={createForm.isPending}>
                {createForm.isPending ? (
                  <Loader2 className="animate-spin" aria-hidden="true" />
                ) : (
                  <Plus aria-hidden="true" />
                )}
                {createForm.isPending ? 'Creating…' : 'Create form'}
              </GradientButton>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {created && (
        <ShareDialog
          open
          onOpenChange={(next) => {
            if (!next) goToBuilder()
          }}
          form={created.form}
          manageToken={created.manageToken}
          variant="created"
          footer={
            <GradientButton type="button" onClick={goToBuilder}>
              I saved it, open the builder
              <ArrowRight aria-hidden="true" />
            </GradientButton>
          }
        />
      )}
    </>
  )
}
