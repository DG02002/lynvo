import { createFileRoute, useHydrated } from "@tanstack/react-router"

import { LynvoLink } from "~/components/lynvo-link"
import { Button } from "~/components/ui/button"
import { signOut } from "~/lib/account-session"
import { pageHead } from "~/lib/page-head"

const LogoutPage = () => {
  const isHydrated = useHydrated()
  return (
    <div className="mx-auto flex w-full max-w-sm flex-col gap-6 py-6 text-center md:py-8">
      <LynvoLink className="text-lg font-medium text-foreground no-underline hover:text-foreground hover:no-underline focus-visible:no-underline" />
      <h1 className="mb-4 text-4xl font-normal">Sign out of Lynvo?</h1>
      <Button
        type="button"
        disabled={!isHydrated}
        variant="destructive"
        className="h-13.5 w-full max-w-xs self-center"
        onClick={() => void signOut()}
      >
        Sign out
      </Button>
    </div>
  )
}

export const Route = createFileRoute("/_auth/auth/logout")({
  head: () => pageHead({ title: "Sign out", site: "Lynvo" }),
  component: LogoutPage,
})
