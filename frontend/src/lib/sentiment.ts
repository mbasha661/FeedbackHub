import type { Sentiment } from "@/types";

/** Chart colors per sentiment (Tailwind v4 theme variables). */
export const SENTIMENT_COLORS: Record<Sentiment, string> = {
  positive: "var(--color-emerald-500)",
  neutral: "var(--color-slate-400)",
  negative: "var(--color-rose-500)",
};

export const SENTIMENT_ORDER: Sentiment[] = ["positive", "neutral", "negative"];
