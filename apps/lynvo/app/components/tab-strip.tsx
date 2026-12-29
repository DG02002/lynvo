import { useLayoutEffect, useRef } from "react"
import type { ReactNode } from "react"

import { cn } from "~/lib/utils"

export const TAB_CLASS =
  "flex h-10 shrink-0 items-center gap-2 rounded-xl px-4 text-sm text-foreground hover:text-foreground aria-[current=page]:bg-muted dark:text-foreground dark:hover:text-foreground"

const revealCurrentTab = (scroller: HTMLElement): void => {
  const tab = scroller.querySelector("[aria-current=page]")
  if (!tab) {
    return
  }
  const tabBox = tab.getBoundingClientRect()
  const scrollerBox = scroller.getBoundingClientRect()
  if (tabBox.left < scrollerBox.left || tabBox.right > scrollerBox.right) {
    scroller.scrollLeft +=
      (tabBox.left + tabBox.right - scrollerBox.left - scrollerBox.right) / 2
  }
}

interface TabStripProps {
  readonly currentKey: string
  readonly label: string
  readonly className?: string
  readonly children: ReactNode
}

export const TabStrip = ({
  currentKey,
  label,
  className,
  children,
}: TabStripProps) => {
  const scrollerRef = useRef<HTMLDivElement>(null)

  useLayoutEffect(() => {
    if (currentKey && scrollerRef.current) {
      revealCurrentTab(scrollerRef.current)
    }
  }, [currentKey])

  return (
    <div
      ref={scrollerRef}
      className="scroll-fade-x no-scrollbar overflow-x-auto"
    >
      <nav
        aria-label={label}
        className={cn("flex min-w-max flex-row gap-1.5", className)}
      >
        {children}
      </nav>
    </div>
  )
}
