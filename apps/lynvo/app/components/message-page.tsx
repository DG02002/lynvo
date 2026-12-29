import type { ReactNode } from "react"

import { cn } from "~/lib/utils"

export const MESSAGE_PAGE_ACTION_CLASS =
  "underline underline-offset-4 transition-opacity hover:opacity-70"

interface MessagePageProps {
  readonly title: string
  readonly isFullScreen?: boolean
  readonly children?: ReactNode
}

export const MessagePage = ({
  title,
  isFullScreen = false,
  children,
}: MessagePageProps) => (
  <section
    className={cn(
      "mx-auto flex w-full max-w-3xl flex-col items-center justify-center px-4 py-16 text-center",
      isFullScreen ? "min-h-svh" : "min-h-[calc(100svh-4rem)]"
    )}
  >
    <h1 className="text-4xl font-normal text-balance sm:text-6xl">{title}</h1>
    {children && (
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        {children}
      </div>
    )}
  </section>
)
