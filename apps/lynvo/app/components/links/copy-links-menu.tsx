import type { Menu } from "@base-ui/react/menu"
import { Copy01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { RefObject } from "react"

import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "~/components/ui/dropdown-menu"
import type { CopyableLinks } from "~/features/links/copyable-links"
import type { ServerFailure } from "~/features/links/link-failures"
import { copyText } from "~/lib/copy-text"

import { CopyMenuItem } from "./copy-menu-item"
import { ServerMenuLabel } from "./server-menu-label"

interface CopyLinksMenuProps {
  readonly links: CopyableLinks
  readonly serverFailures?: ReadonlyArray<ServerFailure>
  readonly menuRef: RefObject<Menu.Root.Actions | null>
}

export const CopyLinksMenu = ({
  links: { pageLinks, serverLinks },
  serverFailures,
  menuRef,
}: CopyLinksMenuProps) => {
  if (pageLinks.length + serverLinks.length === 1) {
    const [{ url }] = [...pageLinks, ...serverLinks]
    return (
      <CopyMenuItem label="Copy" copy={() => copyText(url)} menuRef={menuRef} />
    )
  }
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <HugeiconsIcon icon={Copy01Icon} />
        Copy
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent className="w-64">
        <DropdownMenuGroup>
          {pageLinks.map(({ label, url }) => (
            <CopyMenuItem
              key={url}
              label={label}
              copy={() => copyText(url)}
              menuRef={menuRef}
            />
          ))}
        </DropdownMenuGroup>
        {serverLinks.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Extracted links</DropdownMenuLabel>
              {serverLinks.map(({ label, url }) => (
                <CopyMenuItem
                  key={url}
                  label={
                    <ServerMenuLabel
                      name={label}
                      target={url}
                      failures={serverFailures}
                    />
                  }
                  copy={() => copyText(url)}
                  menuRef={menuRef}
                />
              ))}
            </DropdownMenuGroup>
          </>
        )}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
