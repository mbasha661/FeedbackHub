import { useLayoutEffect, useRef } from 'react'
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, ListPlus } from 'lucide-react'
import { useReorderQuestions } from '@/hooks/useForms'
import { cn } from '@/lib/utils'
import type { Question } from '@/types/api'
import { QuestionEditor } from './QuestionEditor'
import { questionElementId } from './questionMeta'

interface QuestionListProps {
  formId: string
  token: string
  questions: Question[]
}

interface SortableQuestionProps {
  formId: string
  token: string
  question: Question
  index: number
  total: number
}

function SortableQuestion({ formId, token, question, index, total }: SortableQuestionProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: question.id,
  })
  const nodeRef = useRef<HTMLLIElement | null>(null)

  // dnd-kit positions items with a dynamic transform; apply it to the DOM node directly
  // (the project forbids JSX `style` props).
  useLayoutEffect(() => {
    const node = nodeRef.current
    if (!node) return
    node.style.transform = CSS.Translate.toString(transform) ?? ''
    node.style.transition = transition ?? ''
  }, [transform, transition])

  const label = question.label.trim() || 'Untitled question'

  return (
    <li
      id={questionElementId(question.id)}
      ref={(node) => {
        nodeRef.current = node
        setNodeRef(node)
      }}
      className={cn('relative', isDragging && 'z-10 opacity-90 [&>article]:shadow-lg [&>article]:ring-2 [&>article]:ring-primary/40')}
    >
      <QuestionEditor
        formId={formId}
        token={token}
        question={question}
        index={index}
        totalQuestions={total}
        dragHandle={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Reorder question ${index + 1}: ${label}`}
            className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden="true" />
          </button>
        }
      />
    </li>
  )
}

/** Sortable list of question editors (drag the handle, or focus it and use Space + arrow keys). */
export function QuestionList({ formId, token, questions }: QuestionListProps) {
  const reorder = useReorderQuestions(formId, token)
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  const positionOf = (id: UniqueIdentifier) => questions.findIndex((q) => q.id === id) + 1
  const labelOf = (id: UniqueIdentifier) => {
    const question = questions.find((q) => q.id === id)
    return question?.label.trim() || 'Untitled question'
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up question ${positionOf(active.id)}, "${labelOf(active.id)}".`,
    onDragOver: ({ active, over }) =>
      over ? `Question "${labelOf(active.id)}" is over position ${positionOf(over.id)} of ${questions.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Question "${labelOf(active.id)}" was dropped at position ${positionOf(over.id)} of ${questions.length}.`
        : `Question "${labelOf(active.id)}" was dropped.`,
    onDragCancel: ({ active }) => `Reordering cancelled. Question "${labelOf(active.id)}" was returned to its position.`,
  }

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const oldIndex = questions.findIndex((q) => q.id === active.id)
    const newIndex = questions.findIndex((q) => q.id === over.id)
    if (oldIndex < 0 || newIndex < 0) return
    const questionIds = arrayMove(questions, oldIndex, newIndex).map((q) => q.id)
    reorder.mutate({ questionIds })
  }

  if (questions.length === 0) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed bg-muted/20 px-6 py-12 text-center">
        <span className="flex size-11 items-center justify-center rounded-xl bg-accent text-accent-foreground">
          <ListPlus className="size-5" aria-hidden="true" />
        </span>
        <div className="space-y-1">
          <h3 className="font-semibold">No questions yet</h3>
          <p className="text-sm text-muted-foreground">
            Add a rating or a comment box below. You need at least one question to publish.
          </p>
        </div>
      </div>
    )
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'To reorder a question, press Space or Enter to pick it up. Use the up and down arrow keys to move it, Space or Enter to drop it, or Escape to cancel.',
        },
      }}
    >
      <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-4" aria-label="Questions">
          {questions.map((question, index) => (
            <SortableQuestion
              key={question.id}
              formId={formId}
              token={token}
              question={question}
              index={index}
              total={questions.length}
            />
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  )
}
