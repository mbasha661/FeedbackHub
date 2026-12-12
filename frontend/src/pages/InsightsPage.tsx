import { AlertCircle, RefreshCw } from 'lucide-react'
import { PageWrapper } from '@/components/layout/PageWrapper'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { ResponsesTrendChart } from '@/components/charts/ResponsesTrendChart'
import { SentimentDonut } from '@/components/charts/SentimentDonut'
import { SentimentTrendChart } from '@/components/charts/SentimentTrendChart'
import { AiSummaryCard } from '@/components/insights/AiSummaryCard'
import { InsightsEmptyState } from '@/components/insights/InsightsEmptyState'
import { InsightsSkeleton } from '@/components/insights/InsightsSkeleton'
import { InsightsStatTiles } from '@/components/insights/InsightsStatTiles'
import { QuestionInsightCard } from '@/components/insights/QuestionInsightCard'
import { SentimentOffNotice } from '@/components/insights/SentimentOffNotice'
import { orderQuestionInsights } from '@/components/insights/insightsMath'
import { useInsights, useInsightsForm } from '@/hooks/useInsights'
import { useManageContext } from '@/hooks/useManageContext'
import { getErrorMessage } from '@/services/api'

/** /manage/:id/insights: stats, trends, AI sentiment + summary and one card per question. */
export default function InsightsPage() {
  const { formId, token } = useManageContext()
  const insightsQuery = useInsights(formId, token)
  const formQuery = useInsightsForm(formId, token)
  const form = formQuery.data

  const header = { title: 'Insights', description: form ? `What people say about “${form.title}”.` : 'Charts and summaries per question.' }

  if (insightsQuery.isPending) {
    return (
      <PageWrapper {...header}>
        <InsightsSkeleton />
      </PageWrapper>
    )
  }

  if (insightsQuery.isError) {
    return (
      <PageWrapper {...header}>
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center" role="alert">
            <AlertCircle className="size-6 text-destructive" aria-hidden="true" />
            <p className="font-medium">Could not load insights</p>
            <p className="text-sm text-muted-foreground">{getErrorMessage(insightsQuery.error)}</p>
            <Button type="button" variant="outline" onClick={() => void insightsQuery.refetch()}>
              <RefreshCw aria-hidden="true" />
              Try again
            </Button>
          </CardContent>
        </Card>
      </PageWrapper>
    )
  }

  const insights = insightsQuery.data
  const { sentiment } = insights

  if (insights.totalResponses === 0) {
    return (
      <PageWrapper {...header}>
        <InsightsEmptyState slug={form?.slug} status={form?.status} />
      </PageWrapper>
    )
  }

  const ordered = orderQuestionInsights(insights.questions, form?.questions)

  return (
    <PageWrapper {...header}>
      <div className="space-y-6">
        <InsightsStatTiles insights={insights} />

        {!sentiment.enabled && <SentimentOffNotice />}

        {sentiment.enabled ? (
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="lg:col-span-2">
              <ResponsesTrendChart daily={insights.daily} />
            </div>
            <SentimentDonut sentiment={sentiment} />
            <div className="lg:col-span-3">
              <SentimentTrendChart daily={sentiment.daily} />
            </div>
          </div>
        ) : (
          <ResponsesTrendChart daily={insights.daily} />
        )}

        <AiSummaryCard formId={formId} manageToken={token} />

        <section aria-labelledby="questions-heading" className="space-y-4">
          <h2 id="questions-heading" className="text-lg font-semibold tracking-tight">
            Questions
          </h2>
          {ordered.length === 0 ? (
            <p className="text-sm text-muted-foreground">This form has no questions.</p>
          ) : (
            ordered.map(({ insight, question }, index) => (
              <QuestionInsightCard
                key={insight.questionId}
                insight={insight}
                question={question}
                index={index}
                sentimentEnabled={sentiment.enabled}
              />
            ))
          )}
        </section>
      </div>
    </PageWrapper>
  )
}
