import { ArrowLeft01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { IconSvgElement } from "@hugeicons/react"

import { Button } from "~/components/ui/button"

export interface ImmersiveBackLook {
  readonly icon: IconSvgElement
  readonly label: string
}

interface ImmersiveBackButtonProps {
  readonly look?: ImmersiveBackLook
  readonly onNavigateBack: () => void
}

const BACK_LOOK: ImmersiveBackLook = { icon: ArrowLeft01Icon, label: "Back" }

export const ImmersiveBackButton = ({
  look = BACK_LOOK,
  onNavigateBack,
}: ImmersiveBackButtonProps) => (
  <Button
    data-nav-back
    type="button"
    variant="immersive-back"
    size="immersive-back"
    aria-label={look.label}
    onClick={onNavigateBack}
  >
    <HugeiconsIcon
      icon={look.icon}
      className="size-6 text-foreground"
      data-icon="inline-start"
    />
    <span className="hidden tracking-tight md:inline">{look.label}</span>
  </Button>
)
