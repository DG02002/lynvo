import { DialogActionButton } from "~/components/dialog-action-button"
import { Checkbox } from "~/components/ui/checkbox"
import { DialogClose } from "~/components/ui/dialog"

interface LinkSelectionFooterProps {
  readonly selectableCount: number
  readonly isAllSelected: boolean
  readonly selectedCount: number
  readonly onToggleSelectAll: () => void
  readonly onConfirm: () => void
  readonly confirmButtonDataAttributes?: Readonly<Record<string, string>>
}

export const LinkSelectionFooter = ({
  selectableCount,
  isAllSelected,
  selectedCount,
  onToggleSelectAll,
  onConfirm,
  confirmButtonDataAttributes,
}: LinkSelectionFooterProps) => (
  <div className="z-10 flex flex-col gap-3 border-t bg-popover px-4 py-4 sm:flex-row sm:items-center sm:justify-between md:px-8 md:py-6">
    {selectableCount > 0 && (
      <div className="flex min-h-11 w-full items-center justify-between gap-3 sm:w-auto sm:justify-start">
        <label
          className="grid cursor-pointer grid-cols-[1.25rem_auto] items-center gap-x-3 pl-2"
          onClick={(event) => {
            if (
              event.target instanceof Element &&
              event.target.closest('[data-slot="checkbox"]')
            ) {
              return
            }
            event.preventDefault()
            onToggleSelectAll()
          }}
        >
          <span className="flex size-5 items-center justify-center">
            <Checkbox
              checked={isAllSelected}
              onCheckedChange={onToggleSelectAll}
            />
          </span>
          <span className="text-sm font-medium">Select all</span>
        </label>
        <span className="text-sm tabular-nums text-muted-foreground">
          {selectedCount} selected
        </span>
      </div>
    )}
    <div className="flex w-full flex-row gap-3 sm:ml-auto sm:w-auto">
      <DialogClose
        render={
          <DialogActionButton
            variant="secondary"
            className="w-auto min-w-0 flex-1 shrink sm:flex-none"
          />
        }
      >
        Cancel
      </DialogClose>
      <DialogActionButton
        {...confirmButtonDataAttributes}
        onClick={onConfirm}
        disabled={selectedCount === 0}
        className="w-auto min-w-0 flex-1 shrink sm:flex-none"
      >
        Save
      </DialogActionButton>
    </div>
  </div>
)
