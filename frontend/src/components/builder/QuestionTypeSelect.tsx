import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import type { QuestionType } from '@/types/api'
import { QUESTION_TYPES } from './questionMeta'

interface QuestionTypeSelectProps {
  id?: string
  value: QuestionType
  onChange: (value: QuestionType) => void
  disabled?: boolean
  className?: string
  'aria-label'?: string
}

function isQuestionType(value: string): value is QuestionType {
  return QUESTION_TYPES.some((meta) => meta.type === value)
}

/** Dropdown for the 6 question types, with icons. */
export function QuestionTypeSelect({ id, value, onChange, disabled, className, ...rest }: QuestionTypeSelectProps) {
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        if (isQuestionType(next)) onChange(next)
      }}
      disabled={disabled}
    >
      <SelectTrigger id={id} className={cn('w-full sm:w-52', className)} aria-label={rest['aria-label']}>
        <SelectValue placeholder="Question type" />
      </SelectTrigger>
      <SelectContent>
        {QUESTION_TYPES.map(({ type, label, icon: Icon }) => (
          <SelectItem key={type} value={type}>
            <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
