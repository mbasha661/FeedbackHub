import { Frown, Meh, Smile } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { Sentiment, SentimentStatus } from "@/types";

const STYLES: Record<Sentiment, { label: string; className: string; Icon: typeof Smile }> = {
  positive: {
    label: "Positive",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
    Icon: Smile,
  },
  neutral: { label: "Neutral", className: "border-slate-200 bg-slate-50 text-slate-600", Icon: Meh },
  negative: { label: "Negative", className: "border-rose-200 bg-rose-50 text-rose-700", Icon: Frown },
};

export interface SentimentBadgeProps {
  sentiment: Sentiment | null;
  score?: number | null;
  status?: SentimentStatus | null;
  className?: string;
}

/** Colored sentiment chip. Shows "Analyzing…"/"Not analyzed" states when no label is available. */
export function SentimentBadge({ sentiment, score, status, className }: SentimentBadgeProps) {
  if (!sentiment) {
    if (!status) return null;
    const text =
      status === "pending" ? "Analyzing…" : status === "failed" ? "Analysis failed" : "Not analyzed";
    return (
      <Badge variant="outline" className={cn("text-muted-foreground", className)}>
        {text}
      </Badge>
    );
  }
  const { label, className: tone, Icon } = STYLES[sentiment];
  const badge = (
    <Badge variant="outline" className={cn(tone, className)} aria-label={`Sentiment: ${label}`}>
      <Icon aria-hidden="true" />
      {label}
    </Badge>
  );
  if (score === null || score === undefined) return badge;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent>Score {score > 0 ? "+" : ""}{score.toFixed(2)} (−1 to +1)</TooltipContent>
    </Tooltip>
  );
}
