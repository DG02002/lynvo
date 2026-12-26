import {
  AirplayLineIcon,
  Logout05Icon,
  Settings01Icon,
  UserIcon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { Link } from "react-router"

import { Button } from "~/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { sitePaths } from "~/lib/paths"
import { useViewTransition } from "~/lib/use-client-profile"

export const UserMenu = ({
  name,
  email,
  onRemotePlay,
  onLogout,
}: {
  name?: string | null
  email: string
  onRemotePlay: () => void
  onLogout: () => void
}) => {
  const viewTransition = useViewTransition()

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="adaptive"
            aria-label={name || email || "Account"}
          >
            <HugeiconsIcon icon={UserIcon} className="size-4" strokeWidth={2} />
            <span className="hidden text-base font-normal sm:inline">
              {name || email}
            </span>
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="w-max min-w-max">
        <DropdownMenuItem
          render={
            <Link
              to="#"
              onClick={(event) => {
                event.preventDefault()
                onRemotePlay()
              }}
              className="cursor-pointer"
            >
              <HugeiconsIcon icon={AirplayLineIcon} strokeWidth={2} />
              <span>Remote Play</span>
            </Link>
          }
        />
        <DropdownMenuItem
          render={
            <Link
              to={sitePaths.settings}
              prefetch="intent"
              viewTransition={viewTransition}
              className="cursor-pointer"
            >
              <HugeiconsIcon icon={Settings01Icon} strokeWidth={2} />
              <span>Settings</span>
            </Link>
          }
        />
        <DropdownMenuItem
          nativeButton
          render={
            <button
              type="button"
              onClick={onLogout}
              className="w-full cursor-pointer"
            >
              <HugeiconsIcon icon={Logout05Icon} strokeWidth={2} />
              <span>Sign out</span>
            </button>
          }
        />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
