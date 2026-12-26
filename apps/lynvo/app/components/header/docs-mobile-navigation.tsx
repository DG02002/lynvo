import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"
import { Cancel01Icon, Menu01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useState } from "react"
import { useLocation } from "react-router"

import { LogoLink } from "~/components/logo"
import { Button } from "~/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog"
import { getDocumentationPageSlugFromPathname } from "~/features/site/docs/docs-sections"
import type { DocumentationSectionKey } from "~/features/site/docs/docs-sections"
import { DocsSidebarContents } from "~/features/site/docs/docs-sidebar-contents"
import type { DocsSidebarGroup } from "~/features/site/docs/docs-sidebar-contents"

import { HeaderAccountControls } from "./account-controls"
import { DocsSectionSwitcher } from "./docs-section-switcher"

const desktopMediaQuery = "(min-width: 64rem)"

export const DocsMobileNavigation = ({
  sectionKey,
  groups,
}: {
  sectionKey: DocumentationSectionKey
  groups: ReadonlyArray<DocsSidebarGroup>
}) => {
  const { pathname, key: locationKey } = useLocation()
  const [menuState, setMenuState] = useState({
    open: false,
    locationKey,
  })
  // Opening records the current location, so any navigation (including a
  // same-path link) no longer matches and closes the panel without an effect.
  const open = menuState.open && menuState.locationKey === locationKey
  const currentSlug = getDocumentationPageSlugFromPathname(sectionKey, pathname)

  useEffect(() => {
    const desktopQuery = window.matchMedia(desktopMediaQuery)
    const closeOnDesktop = () => {
      if (desktopQuery.matches) {
        setMenuState((state) => ({ ...state, open: false }))
      }
    }
    desktopQuery.addEventListener("change", closeOnDesktop)
    return () => desktopQuery.removeEventListener("change", closeOnDesktop)
  }, [])

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => setMenuState({ open: nextOpen, locationKey })}
    >
      <DialogTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open navigation"
            className="size-11 lg:hidden"
          />
        }
      >
        <HugeiconsIcon
          icon={Menu01Icon}
          aria-hidden="true"
          className="size-5"
          strokeWidth={1.75}
        />
      </DialogTrigger>
      <DialogPortal>
        <DialogPrimitive.Popup className="fixed inset-0 z-50 flex h-dvh w-screen flex-col overflow-hidden bg-background text-foreground outline-none transition-opacity duration-200 starting:opacity-0 motion-reduce:transition-none">
          <DialogTitle className="sr-only">Documentation menu</DialogTitle>

          <div className="box-content flex h-14 shrink-0 items-center justify-between gap-3 border-b border-border px-6 md:h-16">
            <div className="flex min-w-0 items-center gap-2">
              <LogoLink
                variant="text-only"
                size="sm"
                className="rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              />
              <span
                aria-hidden="true"
                className="h-5 w-0.5 shrink-0 bg-foreground/25"
              />
              <DocsSectionSwitcher sectionKey={sectionKey} />
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <HeaderAccountControls
                showSaveAction={false}
                showUserMenu={false}
              />
              <DialogClose
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label="Close navigation"
                    className="size-11"
                  />
                }
              >
                <HugeiconsIcon
                  icon={Cancel01Icon}
                  aria-hidden="true"
                  className="size-5"
                  strokeWidth={1.75}
                />
              </DialogClose>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
            <DocsSidebarContents groups={groups} currentSlug={currentSlug} />
          </div>
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  )
}
