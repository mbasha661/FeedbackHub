import type { ComponentProps } from "react"
import { cn } from "@/lib/utils"

interface GlassCardProps extends ComponentProps<"div"> {
  /** Lift + shadow on hover (for clickable cards) */
  interactive?: boolean
}

/** Translucent card with a soft border; use for highlighted containers. */
function GlassCard({ className, interactive = false, ...props }: GlassCardProps) {
  return (
    <div
      data-slot="glass-card"
      className={cn(
        "rounded-xl border border-border/70 bg-card/70 p-6 shadow-sm backdrop-blur-md",
        interactive &&
          "transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md focus-within:ring-2 focus-within:ring-ring/40",
        className,
      )}
      {...props}
    />
  )
}

export { GlassCard, type GlassCardProps }
