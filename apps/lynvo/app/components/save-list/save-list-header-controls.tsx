import { Label } from "~/components/ui/label"
import { Switch } from "~/components/ui/switch"

interface FolderTitleDisplayToggleProps {
  readonly titleDisplay: FolderTitleDisplay
  readonly onToggle: () => void
}

export const FolderTitleDisplayToggleButton = ({
  titleDisplay,
  onToggle,
}: FolderTitleDisplayToggleProps) => {
  return (
    <Label
      htmlFor="episode-names-switch"
      variant="switch-row"
      data-slot="episode-names-switch"
    >
      <Switch
        id="episode-names-switch"
        size="sm"
        checked={titleDisplay === "episode"}
        onCheckedChange={() => onToggle()}
      />
      <span className="tracking-tight">Show episode names</span>
    </Label>
  )
}
