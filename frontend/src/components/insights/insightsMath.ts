import type { Insights, Question, QuestionInsight } from '@/types'

/** Mean of all ratings across rating questions (weighted by answers), or null. */
export function averageRating(insights: Insights): number | null {
  let sum = 0
  let count = 0
  for (const q of insights.questions) {
    if (q.type === 'rating' && q.average !== null && q.answered > 0) {
      sum += q.average * q.answered
      count += q.answered
    }
  }
  return count > 0 ? sum / count : null
}

/** Pair each insight with its question and sort by question position (insights order as fallback). */
export function orderQuestionInsights(
  insights: QuestionInsight[],
  questions: Question[] | undefined,
): { insight: QuestionInsight; question: Question | undefined }[] {
  const byId = new Map((questions ?? []).map((q) => [q.id, q]))
  return insights
    .map((insight, index) => ({ insight, question: byId.get(insight.questionId), index }))
    .sort((a, b) => (a.question?.position ?? a.index) - (b.question?.position ?? b.index) || a.index - b.index)
    .map(({ insight, question }) => ({ insight, question }))
}
