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
import { Outlet } from "@tanstack/react-router"
import { useRef } from "react"

import { Link } from "~/components/app-link"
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

const SettingsNavigation = ({ mobile = false }: { mobile?: boolean }) => (
  <nav
    aria-label="Settings sections"
    className={cn(
      "gap-1 bg-transparent",
      mobile
        ? "flex min-w-max flex-row gap-1.5"
        : "flex w-full flex-col items-stretch"
    )}
  >
    {settingsTabs.map((item) => (
      <Link
        key={item.value}
        to={`/settings/${item.value}`}
        preload={getLinkPreload()}
        resetScroll={false}
        className={cn(
          "flex items-center text-foreground hover:text-foreground aria-[current=page]:bg-muted dark:text-foreground dark:hover:text-foreground",
          mobile
            ? "h-10 rounded-xl px-4 gap-2 text-sm"
            : "h-11 justify-start rounded-2xl px-4 gap-2.5 text-base"
        )}
      >
        <HugeiconsIcon
          icon={item.icon}
          data-icon="inline-start"
          className={mobile ? "size-5" : "size-6"}
        />
        {item.label}
      </Link>
    ))}
  </nav>
)

export const SettingsLayout = () => {
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "settings" })
  return (
    <div
      ref={containerRef}
      className={cn(
        PAGE_GUTTER_CLASS,
        "mx-auto w-full max-w-4xl py-6 md:py-10"
      )}
    >
      <div className="mb-6 text-center md:mb-10">
        <h1 className="py-4 text-4xl font-normal text-balance md:py-6 md:text-6xl">
          Settings
        </h1>
      </div>
      <div className="min-h-svh bg-background md:flex md:flex-row md:gap-0">
        <aside
          data-nav-region="sidebar"
          className="hidden w-64 shrink-0 border-r pr-4 md:flex md:flex-col"
        >
          <SettingsNavigation />
        </aside>
        <div className="border-b py-4 md:hidden">
          <div className="scroll-fade-x no-scrollbar overflow-x-auto">
            <SettingsNavigation mobile />
          </div>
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
