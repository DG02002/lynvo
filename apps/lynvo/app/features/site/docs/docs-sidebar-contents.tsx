import { HugeiconsIcon } from "@hugeicons/react"
import { Link } from "react-router"

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "~/components/ui/accordion"
import { cn } from "~/lib/utils"

import { getDocumentationPageIcon } from "./docs-navigation-icons"

// The non-current press previews the selected bg-muted instead of the shared
// press tint: pressing darker than the page you land on would read wrong.
const getNavigationLinkStateClassName = (isCurrentPage: boolean) =>
  isCurrentPage
    ? "bg-muted font-medium text-foreground"
    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground active:bg-muted"

export type DocsSidebarGroup = {
  readonly group: string
  readonly pages: ReadonlyArray<
    Pick<DocumentationPage, "slug" | "url" | "navLabel" | "preloadContent">
  >
}

export const DocsSidebarContents = ({
  groups,
  currentSlug,
}: {
  groups: ReadonlyArray<DocsSidebarGroup>
  currentSlug?: string
}) => {
  const currentGroup = currentSlug
    ? groups.find((group) =>
        group.pages.some((page) => page.slug === currentSlug)
      )
    : undefined

  return (
    <nav aria-label="Documentation navigation" className="flex-1 space-y-0.5">
      {groups.map((group) => (
        <Accordion
          key={group.group}
          multiple
          variant="plain"
          defaultValue={
            !currentSlug || currentGroup === group ? [group.group] : []
          }
        >
          <AccordionItem value={group.group} variant="borderless">
            <AccordionTrigger variant="nav">{group.group}</AccordionTrigger>
            <AccordionContent variant="nav" className="-mx-4">
              <ul className="flex flex-col gap-0.5">
                {group.pages.map((page) => {
                  const isCurrentPage = page.slug === currentSlug

                  return (
                    <li key={page.slug}>
                      <Link
                        to={page.url}
                        prefetch="intent"
                        onFocus={page.preloadContent}
                        onMouseEnter={page.preloadContent}
                        aria-current={isCurrentPage ? "page" : undefined}
                        className={cn(
                          "flex items-center gap-2.5 rounded-lg px-3 py-2 no-underline! text-sm leading-5 tracking-tight transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
                          getNavigationLinkStateClassName(isCurrentPage)
                        )}
                      >
                        <HugeiconsIcon
                          icon={getDocumentationPageIcon(page.slug)}
                          aria-hidden="true"
                          className="size-4 shrink-0"
                          strokeWidth={1.75}
                        />
                        <span className="truncate">{page.navLabel}</span>
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      ))}
    </nav>
  )
}
