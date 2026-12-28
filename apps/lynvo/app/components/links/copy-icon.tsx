import { Copy01Icon, Tick02Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"

import { AnimatedStateIcon } from "~/components/animated-state-icon"

interface CopyIconProps {
  readonly isCopied: boolean
  readonly className?: string
}

export const CopyIcon = ({ isCopied, className }: CopyIconProps) => (
  <>
    <AnimatedStateIcon stateKey={isCopied ? "copied" : "copy"}>
      <HugeiconsIcon
        icon={isCopied ? Tick02Icon : Copy01Icon}
        className={className}
      />
    </AnimatedStateIcon>
    <span role="status" className="sr-only">
      {isCopied ? "Link copied" : ""}
    </span>
  </>
)
