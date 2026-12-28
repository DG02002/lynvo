import { lazyRouteComponent } from "@tanstack/react-router"

export const DocsSectionSwitcher = lazyRouteComponent(
  () => import("./docs-section-switcher"),
  "DocsSectionSwitcher"
)

export const DocsMobileNavigation = lazyRouteComponent(
  () => import("./docs-mobile-navigation-with-catalog"),
  "DocsMobileNavigationWithCatalog"
)

export const loadDocsHeaderParts = async (): Promise<void> => {
  await Promise.all([
    DocsSectionSwitcher.preload?.(),
    DocsMobileNavigation.preload?.(),
  ])
}
