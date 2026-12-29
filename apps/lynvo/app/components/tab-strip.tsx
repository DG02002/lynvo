import type { ReactNode } from "react"

import { cn } from "~/lib/utils"

export const TAB_CLASS =
  "flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm text-foreground hover:text-foreground aria-[current=page]:bg-muted dark:text-foreground dark:hover:text-foreground"

interface TabStripProps {
  readonly label: string
  readonly className?: string
  readonly children: ReactNode
}

export const TabStrip = ({ label, className, children }: TabStripProps) => (
  <div className="scroll-fade-x no-scrollbar overflow-x-auto">
    <nav
      aria-label={label}
      className={cn("flex min-w-max flex-row gap-1.5", className)}
    >
      {children}
    </nav>
  </div>
)
