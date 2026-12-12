import type { ComponentProps } from "react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

/**
 * Primary call-to-action: shadcn Button with an accent gradient and a subtle lift.
 * Accepts every Button prop (size, asChild, disabled, ...).
 */
function GradientButton({ className, ...props }: Omit<ComponentProps<typeof Button>, "variant">) {
  return (
    <Button
      className={cn(
        "bg-gradient-to-r from-primary to-chart-2 text-primary-foreground shadow-sm transition-all duration-200",
        "hover:-translate-y-0.5 hover:shadow-md hover:brightness-110 active:translate-y-0 active:scale-[0.98]",
        className,
      )}
      {...props}
    />
  )
}

export { GradientButton }
