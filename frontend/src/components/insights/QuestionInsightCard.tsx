import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChoiceBarChart } from '@/components/charts/ChoiceBarChart'
import { RatingSummary } from '@/components/charts/RatingSummary'
import { formatCount } from '@/components/charts/format'
import type { Question, QuestionInsight, QuestionType } from '@/types'
import { TextAnswersList } from './TextAnswersList'

const TYPE_LABELS: Record<QuestionType, string> = {
  short_text: 'Short text',
  long_text: 'Long text',
  multiple_choice: 'Multiple choice',
  checkboxes: 'Checkboxes',
  rating: 'Rating',
  yes_no: 'Yes / No',
}

function InsightBody({ insight, sentimentEnabled }: { insight: QuestionInsight; sentimentEnabled: boolean }) {
  switch (insight.type) {
    case 'rating':
      return <RatingSummary insight={insight} />
    case 'short_text':
    case 'long_text':
      return <TextAnswersList insight={insight} sentimentEnabled={sentimentEnabled} />
    case 'multiple_choice':
    case 'checkboxes':
    case 'yes_no':
      return <ChoiceBarChart insight={insight} />
  }
}

interface QuestionInsightCardProps {
  insight: QuestionInsight
  question?: Question
  index: number
  sentimentEnabled: boolean
}

/** One card per question: picks the right visual for the question type. */
export function QuestionInsightCard({ insight, question, index, sentimentEnabled }: QuestionInsightCardProps) {
  const titleId = `question-${insight.questionId}-title`
  return (
    <Card className="gap-4" aria-labelledby={titleId}>
      <CardHeader>
        <CardTitle id={titleId} className="leading-snug break-words">
          <span className="mr-1.5 text-muted-foreground tabular-nums">{index + 1}.</span>
          {question?.label ?? `Question ${index + 1}`}
        </CardTitle>
        <CardDescription>
          {TYPE_LABELS[insight.type]} · {formatCount(insight.answered)} {insight.answered === 1 ? 'answer' : 'answers'}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {insight.answered === 0 ? (
          <p className="text-sm text-muted-foreground">No answers to this question yet.</p>
        ) : (
          <InsightBody insight={insight} sentimentEnabled={sentimentEnabled} />
        )}
      </CardContent>
    </Card>
  )
}
