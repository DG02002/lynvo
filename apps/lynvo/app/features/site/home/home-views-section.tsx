import { useId, useRef, useState } from "react"
import type { KeyboardEvent } from "react"
import { Link } from "react-router"

import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { cn } from "~/lib/utils"

import "./home-views.css"
import { HomeScreenshotPicture } from "./home-screenshot-frame"
import { HOME_SECTION_PY_CLASS } from "./home-sections"

type HomeViewName = "gallery" | "list"

const VIEW_TABS: Array<{
  view: HomeViewName
  label: string
  capture: string
  alt: string
}> = [
  {
    view: "gallery",
    label: "Gallery",
    capture: "library-view-gallery",
    alt: "Lynvo Library in Gallery view",
  },
  {
    view: "list",
    label: "List",
    capture: "library-view-list",
    alt: "Lynvo Library in List view",
  },
]

const LIBRARY_IMAGE_HEIGHT = 1672
// Matches PAGE_GUTTER_CLASS at each breakpoint: 24px, 32px, then 40px per side.
const LIBRARY_DESKTOP_SIZES =
  "(min-width: 1280px) calc(100vw - 80px), (min-width: 1024px) calc(100vw - 64px), calc(100vw - 48px)"
const LIBRARY_PHONE_SIZES = "calc(100vw - 48px)"

export const HomeViewsSection = () => {
  const [activeView, setActiveView] = useState<HomeViewName>("gallery")
  const tabRefs = useRef<
    Partial<Record<HomeViewName, HTMLButtonElement | null>>
  >({})
  const idPrefix = useId()
  const panelId = `${idPrefix}-panel`
  const getTabId = (view: HomeViewName) => `${idPrefix}-tab-${view}`

  // Roving tabindex: arrows move focus and select together, so a D-pad or
  // keyboard user moves through the views without a separate Enter press.
  const handleTabKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") {
      return
    }
    event.preventDefault()
    const step = event.key === "ArrowRight" ? 1 : -1
    const next = VIEW_TABS[(index + step + VIEW_TABS.length) % VIEW_TABS.length]
    setActiveView(next.view)
    tabRefs.current[next.view]?.focus()
  }

  return (
    <section
      className={cn(
        PAGE_GUTTER_CLASS,
        HOME_SECTION_PY_CLASS,
        "mx-auto flex w-full flex-col gap-12 md:gap-16"
      )}
    >
      <div className="flex max-w-3xl flex-col gap-5">
        <h2 className="text-balance text-4xl font-normal text-foreground md:text-5xl lg:text-6xl">
          Two ways to see your Library.
        </h2>
        <p className="max-w-xl text-pretty text-lg leading-relaxed text-muted-foreground sm:text-xl">
          Gallery groups related movies and shows with Artwork. List shows each
          Saved link in a row with its file name, size, and Source. Pick a tab
          to compare them. You can change the view in Settings &gt; General.
        </p>
        <Link
          prefetch="intent"
          to="/docs/library-views"
          className="inline-flex w-fit items-center rounded-sm text-base text-foreground underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          Learn more about Library views →
        </Link>
      </div>

      <div className="relative" data-capture-target="library-views">
        <div
          role="tablist"
          aria-label="Saved links view"
          className="absolute top-0 left-1/2 z-10 inline-flex -translate-x-1/2 -translate-y-1/2 gap-1 rounded-full border border-border bg-muted p-1 shadow-sm"
        >
          {VIEW_TABS.map(({ view, label }, index) => {
            const isActive = view === activeView
            return (
              <button
                key={view}
                ref={(element) => {
                  tabRefs.current[view] = element
                }}
                id={getTabId(view)}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls={panelId}
                tabIndex={isActive ? 0 : -1}
                className="min-h-10 cursor-pointer rounded-full px-5 text-base font-medium text-foreground/70 transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-selected:bg-background aria-selected:text-foreground aria-selected:shadow-sm"
                onClick={() => setActiveView(view)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                {label}
              </button>
            )
          })}
        </div>

        <div
          id={panelId}
          role="tabpanel"
          aria-labelledby={getTabId(activeView)}
          className="grid overflow-hidden rounded-xl border border-border"
        >
          {VIEW_TABS.map(({ view, capture, alt }) => {
            const isActive = view === activeView
            return (
              <div
                key={view}
                aria-hidden={!isActive}
                data-state={isActive ? "active" : "inactive"}
                data-library-view=""
                className="col-start-1 row-start-1"
              >
                <HomeScreenshotPicture
                  name={capture}
                  theme="light"
                  alt={alt}
                  desktopHeight={LIBRARY_IMAGE_HEIGHT}
                  phoneHeight={1848}
                  desktopSizes={LIBRARY_DESKTOP_SIZES}
                  phoneSizes={LIBRARY_PHONE_SIZES}
                  loading="lazy"
                />
                <HomeScreenshotPicture
                  name={capture}
                  theme="dark"
                  alt={alt}
                  desktopHeight={LIBRARY_IMAGE_HEIGHT}
                  phoneHeight={1848}
                  desktopSizes={LIBRARY_DESKTOP_SIZES}
                  phoneSizes={LIBRARY_PHONE_SIZES}
                  loading="lazy"
                />
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
