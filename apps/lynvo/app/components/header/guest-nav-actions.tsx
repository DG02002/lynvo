import { Link } from "react-router"

import { buttonVariants } from "~/components/ui/button"
import { authCopy } from "~/features/auth/auth.copy"
import { authPaths } from "~/lib/paths"
import { useViewTransition } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

export const GuestNavActions = () => {
  const viewTransition = useViewTransition()

  return (
    <div className="flex items-center gap-2">
      <Link
        to={authPaths.signIn}
        prefetch="intent"
        viewTransition={viewTransition}
        className={cn(buttonVariants({ variant: "default" }), "px-4")}
      >
        {authCopy.nav.signIn}
      </Link>
    </div>
  )
}
