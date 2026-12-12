/**
 * Shared API contract. Mirrors the backend Pydantic schemas exactly
 * (camelCase via alias_generator=to_camel). Source: PRPs/feedback-forms-generator-prp.md.
 */

export type FormStatus = "draft" | "published" | "closed";
export type QuestionType = "short_text" | "long_text" | "multiple_choice" | "checkboxes" | "rating" | "yes_no";

export interface Question { id: number; type: QuestionType; label: string; helpText: string | null;
  required: boolean; options: string[]; position: number; }

export interface Form { id: string; slug: string; title: string; description: string | null;
  status: FormStatus; thankYouMessage: string | null; questions: Question[];
  responseCount: number; createdAt: string; updatedAt: string;
  publishedAt: string | null; closedAt: string | null;
  /** Closed by an administrator: the owner cannot publish/reopen it (409). */
  adminLocked: boolean; }

export interface FormCreated { form: Form; manageToken: string; manageUrl: string; publicUrl: string; }

export interface PublicForm { slug: string; title: string; description: string | null;
  status: FormStatus; thankYouMessage: string | null; questions: Question[]; }

export type AnswerValue = string | string[] | number;
export interface SubmitResponse { answers: { questionId: number; value: AnswerValue }[]; website?: string; } // website = honeypot

export type Sentiment = "positive" | "neutral" | "negative";
export type SentimentStatus = "pending" | "done" | "failed" | "skipped";
export type FormTemplate = "blank" | "customer_review" | "restaurant" | "service" | "event";

export interface CreateFormRequest { title: string; description?: string | null; template?: FormTemplate; } // default "blank"
export interface TemplateInfo { id: FormTemplate; name: string; description: string; questionCount: number; }

export interface ResponseItem { id: string; submittedAt: string;
  overallSentiment: Sentiment | null;                      // mean score of analyzed text answers -> label
  answers: { questionId: number; value: AnswerValue;
             sentiment: Sentiment | null; sentimentScore: number | null;
             sentimentStatus: SentimentStatus | null }[]; }

export interface SentimentInsights {
  enabled: boolean;                                         // false when OPENAI_API_KEY is not set
  analyzed: number; pending: number; failed: number;
  counts: { positive: number; neutral: number; negative: number };
  averageScore: number | null;
  daily: { date: string; positive: number; neutral: number; negative: number }[]; // last 30 days
}

export interface AiSummary { summary: string; themes: { theme: string; sentiment: Sentiment; mentions: number }[];
  responseCount: number; model: string; generatedAt: string; stale: boolean; } // stale = new responses since generated
export interface SentimentRetryResult { queued: number; }
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number; }

export interface Insights { totalResponses: number; firstResponseAt: string | null; lastResponseAt: string | null;
  daily: { date: string; count: number }[];               // last 30 days, zero-filled
  questions: QuestionInsight[];
  sentiment: SentimentInsights; }
export type QuestionInsight =
  | { questionId: number; type: "multiple_choice" | "checkboxes" | "yes_no"; answered: number;
      options: { option: string; count: number; percent: number }[] }
  | { questionId: number; type: "rating"; answered: number; average: number | null;
      distribution: { rating: 1|2|3|4|5; count: number }[] }
  | { questionId: number; type: "short_text" | "long_text"; answered: number;
      sentimentCounts: { positive: number; neutral: number; negative: number };
      latest: { responseId: string; value: string; submittedAt: string;
                sentiment: Sentiment | null; sentimentScore: number | null }[] };   // latest 50

export interface AdminStats { totalForms: number; publishedForms: number; totalResponses: number; responsesLast7Days: number; }
export interface AdminFormRow { id: string; slug: string; title: string; status: FormStatus; responseCount: number; createdAt: string; adminLocked: boolean; }

export interface ApiError { detail: string | { loc: (string|number)[]; msg: string }[]; }
