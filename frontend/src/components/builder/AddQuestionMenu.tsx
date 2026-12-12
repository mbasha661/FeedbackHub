import { useState } from 'react'
import { Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAddQuestion } from '@/hooks/useForms'
import type { QuestionType } from '@/types/api'
import { MAX_QUESTIONS, QUESTION_TYPES, newQuestionInput } from './questionMeta'

interface AddQuestionMenuProps {
  formId: string
  token: string
  questionCount: number
  /** Called with the new question id after it was added */
  onAdded?: (questionId: number) => void
}

/** Grid of question types; clicking one appends a new question with sensible defaults. */
export function AddQuestionMenu({ formId, token, questionCount, onAdded }: AddQuestionMenuProps) {
  const addQuestion = useAddQuestion(formId, token)
  const [adding, setAdding] = useState<QuestionType | null>(null)
  const atLimit = questionCount >= MAX_QUESTIONS

  const add = (type: QuestionType) => {
    setAdding(type)
    addQuestion.mutate(newQuestionInput(type), {
      onSuccess: (question) => {
        if (question) onAdded?.(question.id)
      },
      onSettled: () => setAdding(null),
    })
  }

  return (
    <section aria-labelledby="add-question-heading" className="rounded-xl border border-dashed bg-muted/20 p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="add-question-heading" className="flex items-center gap-2 text-sm font-semibold">
          <Plus className="size-4 text-primary" aria-hidden="true" />
          Add a question
        </h2>
        <span className="text-xs text-muted-foreground">
          {questionCount}/{MAX_QUESTIONS} questions
        </span>
      </div>
      {atLimit ? (
        <p className="text-sm text-muted-foreground">You've reached the limit of {MAX_QUESTIONS} questions.</p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {QUESTION_TYPES.map(({ type, label, description, icon: Icon }) => (
            <Button
              key={type}
              type="button"
              variant="outline"
              onClick={() => add(type)}
              disabled={addQuestion.isPending}
              className="h-auto flex-col items-start gap-1 px-3 py-2.5 text-left whitespace-normal transition-all hover:-translate-y-0.5 hover:border-primary/40 active:translate-y-0"
            >
              <span className="flex items-center gap-2 text-sm font-medium">
                {adding === type ? (
                  <Loader2 className="size-4 animate-spin text-primary" aria-hidden="true" />
                ) : (
                  <Icon className="size-4 text-primary" aria-hidden="true" />
                )}
                {label}
              </span>
              <span className="hidden text-xs font-normal text-muted-foreground sm:block">{description}</span>
            </Button>
          ))}
        </div>
      )}
    </section>
  )
}
