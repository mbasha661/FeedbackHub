import { Children, type ReactNode } from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"

interface AnimatedListProps {
  /** Give each child a stable `key`; keys are preserved. */
  children: ReactNode
  className?: string
  itemClassName?: string
  /** Render as <ul>/<li> (default) or <div> */
  as?: "ul" | "div"
}

const container = { hidden: {}, visible: { transition: { staggerChildren: 0.05 } } }
const item = { hidden: { opacity: 0, y: 8 }, visible: { opacity: 1, y: 0, transition: { duration: 0.2 } } }

/** List whose items fade in with a short stagger. */
function AnimatedList({ children, className, itemClassName, as = "ul" }: AnimatedListProps) {
  const List = as === "ul" ? motion.ul : motion.div
  const Item = as === "ul" ? motion.li : motion.div
  return (
    <List initial="hidden" animate="visible" variants={container} className={cn(className)}>
      {Children.toArray(children).map((child, index) => {
        const key = typeof child === "object" && child !== null && "key" in child && child.key !== null ? child.key : index
        return (
          <Item key={key} variants={item} className={itemClassName}>
            {child}
          </Item>
        )
      })}
    </List>
  )
}

export { AnimatedList, type AnimatedListProps }
