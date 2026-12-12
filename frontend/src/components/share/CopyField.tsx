import { useEffect, useId, useRef, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'

interface CopyFieldProps {
  label: string
  value: string
  /** Toast shown after copying */
  copiedMessage?: string
  className?: string
  inputClassName?: string
}

/** Read-only input with a copy-to-clipboard button. */
export function CopyField({ label, value, copiedMessage = 'Copied to clipboard', className, inputClassName }: CopyFieldProps) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.success(copiedMessage)
    } catch {
      inputRef.current?.select()
      toast.error('Could not copy automatically. The link is selected: press Ctrl+C / Cmd+C.')
    }
  }

  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          id={id}
          ref={inputRef}
          readOnly
          value={value}
          onFocus={(event) => event.currentTarget.select()}
          className={cn('font-mono text-xs', inputClassName)}
        />
        <Button type="button" variant="outline" onClick={() => void handleCopy()} aria-label={`Copy ${label.toLowerCase()}`}>
          {copied ? <Check className="text-emerald-600" aria-hidden="true" /> : <Copy aria-hidden="true" />}
          <span className="hidden sm:inline">{copied ? 'Copied' : 'Copy'}</span>
        </Button>
      </div>
    </div>
  )
}
