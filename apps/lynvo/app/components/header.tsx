import { Component, lazy, Suspense } from "react"
import type { ReactNode } from "react"
import { useLocation } from "react-router"

import { LogoLink } from "~/components/logo"
import type { DocumentationSectionKey } from "~/features/site/docs/docs-sections"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { isDeveloperDocsRoutePathname, isDocsRoutePathname } from "~/lib/paths"
import { cn } from "~/lib/utils"

import { HeaderAccountControls } from "./header/account-controls"
import { DocsSectionSwitcher } from "./header/docs-section-switcher"

const DocsMobileNavigation = lazy(() =>
  import("./header/docs-mobile-navigation-with-catalog").then(
    ({ DocsMobileNavigationWithCatalog }) => ({
      default: DocsMobileNavigationWithCatalog,
    })
  )
)

const DocsMobileNavigationFallback = () => (
  <a
    href="/docs"
    aria-label="Open documentation"
    className="flex h-11 items-center rounded-md px-3 text-sm text-muted-foreground lg:hidden"
  >
    Docs
  </a>
)

class DocsMobileNavigationBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { didFail: boolean }
> {
  override state = { didFail: false }

  static getDerivedStateFromError() {
    return { didFail: true }
  }

  override componentDidCatch(error: Error) {
    console.error("Docs mobile navigation failed to load", error)
  }

  override render() {
    return this.state.didFail ? this.props.fallback : this.props.children
  }
}

export const Header = ({ showSaveAction }: { showSaveAction: boolean }) => {
  const { pathname } = useLocation()
  const isDocsRoute = isDocsRoutePathname(pathname)
  const isDeveloperRoute = isDeveloperDocsRoutePathname(pathname)
  const sectionKey: DocumentationSectionKey = isDeveloperRoute
    ? "developer"
    : "user"

  const navigationActions = (
    <div className="flex shrink-0 items-center gap-2">
      <HeaderAccountControls
        showSaveAction={showSaveAction && !isDocsRoute}
        showUserMenu={!isDocsRoute}
      />
      {isDocsRoute && (
        <DocsMobileNavigationBoundary
          key={pathname}
          fallback={<DocsMobileNavigationFallback />}
        >
          <Suspense fallback={<DocsMobileNavigationFallback />}>
            <DocsMobileNavigation sectionKey={sectionKey} />
          </Suspense>
        </DocsMobileNavigationBoundary>
      )}
    </div>
  )

  return (
    <header
      data-site-header
      className={`fixed top-0 z-50 w-full bg-background ${isDocsRoute ? "border-b border-border" : ""}`}
    >
      <div
        className={
          isDocsRoute
            ? "flex h-14 w-full items-center md:h-16"
            : cn(
                PAGE_GUTTER_CLASS,
                "relative flex h-14 w-full items-center gap-3 md:h-16"
              )
        }
      >
        <div
          className={
            isDocsRoute
              ? "flex h-full shrink-0 items-center gap-2 px-6 lg:w-72 lg:gap-3 lg:border-r lg:border-border lg:px-5 xl:w-80 xl:px-6"
              : "flex shrink-0 items-center"
          }
        >
          <LogoLink
            variant="text-only"
            size="sm"
            className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
          />
          {isDocsRoute && (
            <>
              <span aria-hidden="true" className="h-5 w-0.5 bg-foreground/25" />
              <DocsSectionSwitcher sectionKey={sectionKey} />
            </>
          )}
        </div>

        {isDocsRoute ? (
          <div className="min-w-0 flex-1">
            <div
              className={cn(
                PAGE_GUTTER_CLASS,
                "mx-auto flex h-full w-full max-w-[80rem] items-center justify-end"
              )}
            >
              {navigationActions}
            </div>
          </div>
        ) : (
          <>
            <div className="min-w-0 flex-1" />
            {navigationActions}
          </>
        )}
      </div>
    </header>
  )
}
