import type { Menu } from "@base-ui/react/menu"
import type { ReactNode, RefObject } from "react"

import { DropdownMenuItem } from "~/components/ui/dropdown-menu"

import { CopyIcon } from "./copy-icon"
import { useCopyFeedback } from "./use-copy-feedback"

interface CopyMenuItemProps {
  readonly label: ReactNode
  readonly copy: () => Promise<void>
  readonly menuRef: RefObject<Menu.Root.Actions | null>
}

export const CopyMenuItem = ({ label, copy, menuRef }: CopyMenuItemProps) => {
  const { isCopied, copyLink } = useCopyFeedback(copy, () =>
    menuRef.current?.close()
  )
  return (
    <DropdownMenuItem closeOnClick={false} onClick={() => void copyLink()}>
      <CopyIcon isCopied={isCopied} />
      {isCopied ? "Copied" : label}
    </DropdownMenuItem>
  )
}
