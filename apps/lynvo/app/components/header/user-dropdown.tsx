import {
  AirplayLineIcon,
  Logout05Icon,
  Settings01Icon,
} from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { Link } from "~/components/app-link"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu"
import { sitePaths } from "~/lib/paths"

import { UserMenuTrigger } from "./user-menu-trigger"
import type { UserMenuProps } from "./user-menu-trigger"

const UserDropdown = ({
  onRemotePlay,
  onLogout,
  ...trigger
}: UserMenuProps) => {
  return (
    <DropdownMenu defaultOpen>
      <DropdownMenuTrigger render={<UserMenuTrigger {...trigger} />} />
      <DropdownMenuContent align="end" className="w-max min-w-max">
        <DropdownMenuItem
          nativeButton
          render={
            <button
              type="button"
              onClick={onRemotePlay}
              className="w-full cursor-pointer"
            >
              <HugeiconsIcon icon={AirplayLineIcon} strokeWidth={2} />
              <span>Remote Play</span>
            </button>
          }
        />
        <DropdownMenuItem
          render={
            <Link to={sitePaths.settings} className="cursor-pointer">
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

export default UserDropdown
