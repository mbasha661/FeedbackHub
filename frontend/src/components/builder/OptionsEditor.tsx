import { useEffect, useRef, type KeyboardEvent } from 'react'
import { Circle, Plus, Square, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { MAX_OPTION_LENGTH, MAX_OPTIONS, MIN_OPTIONS, validateOptions } from './questionMeta'

interface OptionsEditorProps {
  /** Prefix for element ids (unique per question) */
  idPrefix: string
  options: string[]
  onChange: (options: string[]) => void
  /** Checkbox-style (square) markers instead of radio-style (circle) */
  multiple?: boolean
  disabled?: boolean
}

/** Edit the options of a choice question: 2-20 unique, non-empty options. */
export function OptionsEditor({ idPrefix, options, onChange, multiple = false, disabled }: OptionsEditorProps) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([])
  const focusIndexRef = useRef<number | null>(null)
  const { listError, optionErrors } = validateOptions(options)
  const Marker = multiple ? Square : Circle
  const canAdd = options.length < MAX_OPTIONS && !disabled
  const canRemove = options.length > MIN_OPTIONS && !disabled

  useEffect(() => {
    const index = focusIndexRef.current
    if (index === null) return
    focusIndexRef.current = null
    inputRefs.current[index]?.focus()
  }, [options.length])

  const updateAt = (index: number, value: string) => {
    onChange(options.map((option, i) => (i === index ? value : option)))
  }

  const insertAfter = (index: number) => {
    if (!canAdd) return
    const next = [...options]
    next.splice(index + 1, 0, '')
    focusIndexRef.current = index + 1
    onChange(next)
  }

  const removeAt = (index: number) => {
    if (!canRemove) return
    focusIndexRef.current = Math.max(0, index - 1)
    onChange(options.filter((_, i) => i !== index))
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      insertAfter(index)
    } else if (event.key === 'Backspace' && options[index] === '' && canRemove) {
      event.preventDefault()
      removeAt(index)
    }
  }

  return (
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="mb-2 text-sm font-medium">Options</legend>
      <ol className="space-y-2">
        {options.map((option, index) => {
          const inputId = `${idPrefix}-option-${index}`
          const error = optionErrors[index]
          return (
            <li key={index} className="space-y-1">
              <div className="flex items-center gap-2">
                <Marker className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <label htmlFor={inputId} className="sr-only">
                  Option {index + 1}
                </label>
                <Input
                  id={inputId}
                  ref={(node) => {
                    inputRefs.current[index] = node
                  }}
                  value={option}
                  maxLength={MAX_OPTION_LENGTH}
                  placeholder={`Option ${index + 1}`}
                  onChange={(event) => updateAt(index, event.target.value)}
                  onKeyDown={(event) => handleKeyDown(event, index)}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${inputId}-error` : undefined}
                  className={cn('h-8', error && 'border-destructive')}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeAt(index)}
                  disabled={!canRemove}
                  aria-label={`Remove option ${index + 1}`}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              {error && (
                <p id={`${inputId}-error`} className="pl-6 text-xs text-destructive">
                  {error}
                </p>
              )}
            </li>
          )
        })}
      </ol>
      <div className="flex flex-wrap items-center justify-between gap-2 pl-6">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => insertAfter(options.length - 1)}
          disabled={!canAdd}
          className="-ml-3"
        >
          <Plus aria-hidden="true" />
          Add option
        </Button>
        <span className="text-xs text-muted-foreground">
          {options.length}/{MAX_OPTIONS}
        </span>
      </div>
      {listError && (
        <p role="alert" className="pl-6 text-xs text-destructive">
          {listError}
        </p>
      )}
    </fieldset>
  )
}
