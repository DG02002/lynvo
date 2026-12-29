import { Cancel01Icon, Delete02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { openLinkDialog } from "~/components/links/link-dialogs"
import { Button } from "~/components/ui/button"
import { formatItemCount } from "~/lib/format-item-count"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"

import type { ListSelection } from "./row-selection"
import { ImmersiveBrowserHeader } from "./save-list-shared-layout"

interface SelectionHeaderProps {
  readonly selection: ListSelection
  readonly deleteDescription: string
  readonly onDelete: (keys: ReadonlySet<string>) => void
}

export const SelectionHeader = ({
  selection,
  deleteDescription,
  onDelete,
}: SelectionHeaderProps) => {
  const { selectedKeys = new Set<string>(), isEverySelected } = selection
  const isTv = useIsTvBroAndroidTv()
  const itemCount = formatItemCount(selectedKeys.size)
  return (
    <ImmersiveBrowserHeader
      onNavigateBack={selection.stop}
      back={{ icon: Cancel01Icon, label: "Cancel" }}
      title={
        <p
          role="status"
          className="flex min-w-0 items-center px-2 text-base font-medium tracking-tight md:px-4 md:text-lg"
        >
          {selectedKeys.size} selected
        </p>
      }
      center={
        <div className={isTv ? "flex" : "flex items-center px-1"}>
          <Button
            variant={isTv ? "quiet" : "outline"}
            size={isTv ? "tv-selection" : "sm"}
            onClick={selection.toggleEvery}
          >
            {isEverySelected ? "Select none" : "Select all"}
          </Button>
        </div>
      }
      menu={
        <Button
          variant="destructive-quiet"
          size="icon"
          className={
            isTv ? "size-full rounded-none [&_svg]:size-6!" : undefined
          }
          aria-label={`Delete ${itemCount}`}
          disabled={selectedKeys.size === 0}
          onClick={() =>
            openLinkDialog({
              kind: "remove",
              copy: {
                title: `Delete ${itemCount}?`,
                description: deleteDescription,
                confirmLabel: "Delete",
              },
              onRemove: () => {
                onDelete(selectedKeys)
                selection.stop()
              },
            })
          }
        >
          <HugeiconsIcon icon={Delete02Icon} />
        </Button>
      }
    />
  )
}
