import {
  Activity03Icon,
  Globe02Icon,
  HardDriveIcon,
  Key01Icon,
  PlayIcon,
  Plug02Icon,
  SourceCodeSquareIcon,
  Settings01Icon,
  UserCircleIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Outlet, useLocation } from "@tanstack/react-router"
import { useRef } from "react"

import { Link } from "~/components/app-link"
import { TAB_CLASS, TabStrip } from "~/components/tab-strip"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { getLinkPreload } from "~/lib/prefers-less-data"
import { cn } from "~/lib/utils"

const settingsTabs = [
  { value: "general", label: "General", icon: Settings01Icon },
  { value: "account", label: "Account", icon: UserCircleIcon },
  { value: "security", label: "Security and sign-in", icon: Key01Icon },
  { value: "plugins", label: "Plugins", icon: Plug02Icon },
  { value: "proxy", label: "Proxy", icon: Globe02Icon },
  { value: "usage", label: "Usage", icon: Activity03Icon },
  { value: "storage", label: "Storage", icon: HardDriveIcon },
  { value: "player", label: "Player", icon: PlayIcon },
  ...(import.meta.env.DEV
    ? [
        {
          value: "development",
          label: "Development",
          icon: SourceCodeSquareIcon,
        },
      ]
    : []),
] as const

const SETTINGS_LABEL = "Settings sections"

const SettingsLinks = ({ mobile = false }: { mobile?: boolean }) =>
  settingsTabs.map((item) => (
    <Link
      key={item.value}
      to={`/settings/${item.value}`}
      preload={getLinkPreload()}
      resetScroll={false}
      className={cn(
        TAB_CLASS,
        !mobile && "h-11 justify-start gap-2.5 rounded-2xl text-base"
      )}
    >
      <HugeiconsIcon
        icon={item.icon}
        data-icon="inline-start"
        className={mobile ? "size-5" : "size-6"}
      />
      {item.label}
    </Link>
  ))

export const SettingsLayout = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "settings" })
  const pathname = useLocation({ select: (location) => location.pathname })
  return (
    <div
      data-settings-layout
      ref={containerRef}
      className={cn(
        PAGE_GUTTER_CLASS,
        "mx-auto w-full max-w-4xl py-6 md:py-10"
      )}
    >
      <div data-settings-title className="mb-6 text-center md:mb-10">
        <h1 className="py-4 text-4xl font-normal text-balance md:py-6 md:text-6xl">
          Settings
        </h1>
      </div>
      <div
        data-settings-panes
        className="min-h-svh bg-background md:flex md:flex-row md:gap-0"
      >
        <aside
          data-nav-region="sidebar"
          className="hidden w-64 shrink-0 border-r pr-4 md:flex md:flex-col"
        >
          <nav
            aria-label={SETTINGS_LABEL}
            className="flex w-full flex-col items-stretch gap-1"
          >
            <SettingsLinks />
          </nav>
        </aside>
        <div data-settings-strip className="py-4 md:hidden">
          <TabStrip currentKey={pathname} label={SETTINGS_LABEL}>
            <SettingsLinks mobile />
          </TabStrip>
        </div>
        <div
          data-nav-region="list"
          className="min-w-0 flex-1 py-2 sm:px-4 md:px-8 md:py-0"
        >
          <Outlet />
        </div>
      </div>
    </div>
  )
}
