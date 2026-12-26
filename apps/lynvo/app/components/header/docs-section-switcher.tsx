import { ArrowDown01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useRef, useState } from "react"
import type { KeyboardEvent } from "react"

import { getDocumentationSection } from "~/features/site/docs/docs-sections"
import type { DocumentationSectionKey } from "~/features/site/docs/docs-sections"
import { useAppNavigate } from "~/lib/navigation"
import { cn } from "~/lib/utils"

const moveDocsSectionMenuFocus = (
  event: KeyboardEvent<HTMLDivElement>,
  menuItemRefs: Array<HTMLButtonElement | null>
) => {
  const buttons: ReadonlyArray<EventTarget | null> = menuItemRefs
  const focusedIndex = buttons.indexOf(event.target)
  if (focusedIndex < 0) {
    return
  }

  let nextIndex: number
  switch (event.key) {
    case "ArrowDown":
      nextIndex = (focusedIndex + 1) % menuItemRefs.length
      break
    case "ArrowUp":
      nextIndex = (focusedIndex - 1 + menuItemRefs.length) % menuItemRefs.length
      break
    case "Home":
      nextIndex = 0
      break
    case "End":
      nextIndex = menuItemRefs.length - 1
      break
    default:
      return
  }

  event.preventDefault()
  menuItemRefs[nextIndex]?.focus()
}

export const DocsSectionSwitcher = ({
  sectionKey,
}: {
  sectionKey: DocumentationSectionKey
}) => {
  const navigate = useAppNavigate()
  const [sectionListOpen, setSectionListOpen] = useState(false)
  const sectionSwitcherRef = useRef<HTMLButtonElement>(null)
  const sectionMenuItemRefs = useRef<Array<HTMLButtonElement | null>>([])
  const initialSectionMenuItemIndex = useRef(0)
  const restoreSectionSwitcherFocus = useRef(false)
  const currentSection = getDocumentationSection(sectionKey)
  const otherSection = getDocumentationSection(currentSection.otherKey)

  useEffect(() => {
    if (sectionListOpen) {
      sectionMenuItemRefs.current[initialSectionMenuItemIndex.current]?.focus()
      initialSectionMenuItemIndex.current = 0
    } else if (restoreSectionSwitcherFocus.current) {
      sectionSwitcherRef.current?.focus()
      restoreSectionSwitcherFocus.current = false
    }
  }, [sectionListOpen])

  const closeSectionList = (restoreFocus: boolean) => {
    restoreSectionSwitcherFocus.current = restoreFocus
    setSectionListOpen(false)
  }

  return (
    <div className="relative">
      <button
        ref={sectionSwitcherRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={sectionListOpen}
        tabIndex={sectionListOpen ? -1 : 0}
        onClick={() => setSectionListOpen(true)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            initialSectionMenuItemIndex.current =
              event.key === "ArrowUp" ? 1 : 0
            setSectionListOpen(true)
          }
        }}
        className={cn(
          "flex items-center gap-1 rounded-sm px-1 text-lg font-normal tracking-tight text-muted-foreground transition-opacity hover:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          sectionListOpen && "pointer-events-none opacity-0"
        )}
      >
        {currentSection.shortLabel}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          aria-hidden="true"
          className="size-4"
          strokeWidth={2}
        />
      </button>
      {sectionListOpen && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-40 cursor-default"
            onClick={() => closeSectionList(true)}
          />
          <div
            id="docs-section-menu"
            role="menu"
            tabIndex={-1}
            aria-label="Documentation sections"
            className="docs-section-switcher absolute -top-[5px] -left-[5px] z-50 flex flex-col rounded-lg border border-foreground/15 bg-background p-1 shadow-lg"
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault()
                event.stopPropagation()
                event.nativeEvent.stopImmediatePropagation()
                closeSectionList(true)
                return
              }

              if (event.key === "Tab") {
                closeSectionList(false)
                return
              }

              moveDocsSectionMenuFocus(event, sectionMenuItemRefs.current)
            }}
          >
            {[currentSection, otherSection].map((candidate, index) => {
              const isCurrentSection = candidate.key === currentSection.key

              return (
                <button
                  key={candidate.key}
                  ref={(element) => {
                    sectionMenuItemRefs.current[index] = element
                  }}
                  data-section-index={index}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isCurrentSection}
                  tabIndex={-1}
                  onClick={() => {
                    closeSectionList(true)
                    if (!isCurrentSection) {
                      void navigate(candidate.root)
                    }
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-4 rounded-sm px-1 text-lg font-normal tracking-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                    isCurrentSection
                      ? "text-foreground"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {candidate.shortLabel}
                  <HugeiconsIcon
                    icon={Tick02Icon}
                    aria-hidden="true"
                    className={cn(
                      "size-4 shrink-0",
                      !isCurrentSection && "invisible"
                    )}
                    strokeWidth={2}
                  />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
