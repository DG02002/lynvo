import { useRef, useEffect } from "react"

import { Link } from "~/components/app-link"
import {
  AuthDivider,
  AuthFormAlert,
  AuthPolicyLinks,
} from "~/components/auth/auth-form-parts"
import { GoogleSignInButton } from "~/components/auth/google-sign-in-button"
import { LynvoLink } from "~/components/lynvo-link"
import { Button } from "~/components/ui/button"
import { authCopy } from "~/features/auth/auth.copy"
import { useSpatialNavigation } from "~/hooks/use-spatial-navigation"
import { normalizeReturnTo } from "~/lib/auth-cookie"
import { useAppLocation } from "~/lib/navigation"
import { authPaths, savePaths } from "~/lib/paths"
import { keepSharedLinkForSignIn } from "~/lib/shared-link"

const getSignInErrorMessage = (errorReason: string | null) => {
  if (errorReason === "state") {
    return authCopy.signin.expiredError
  }

  if (errorReason === "exchange") {
    return authCopy.signin.exchangeError
  }

  if (errorReason === "invalid_token") {
    return authCopy.signin.invalidTokenError
  }

  if (errorReason) {
    return authCopy.signin.fallbackError
  }

  return null
}

export const LogInPage = () => {
  const { search } = useAppLocation()
  const parameters = new URLSearchParams(search)
  const returnTo = normalizeReturnTo(parameters.get("redirect") ?? undefined)
  const errorReason = parameters.get("error")
  useEffect(keepSharedLinkForSignIn, [])
  const errorMessage = getSignInErrorMessage(errorReason)

  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "log-in" })
  return (
    <div
      ref={containerRef}
      data-google-sign-in-page
      className="mx-auto flex w-full max-w-md flex-col"
    >
      <div data-google-sign-in-content className="flex-1 py-6 pb-16 md:py-8">
        <div
          data-google-sign-in-stack
          className="mx-auto flex w-full max-w-sm flex-col gap-6 text-center"
        >
          <LynvoLink className="text-lg font-medium text-foreground no-underline hover:text-foreground hover:no-underline focus-visible:no-underline" />
          <h1 className="mb-4 text-4xl font-normal">
            {authCopy.signin.pageHeading}
          </h1>
          {errorMessage ? <AuthFormAlert message={errorMessage} /> : null}
          <GoogleSignInButton
            returnTo={returnTo === "/" ? savePaths.root : returnTo}
          />
          <AuthDivider />
          <Button
            variant="secondary"
            className="h-13.5 w-full max-w-xs self-center"
            nativeButton={false}
            render={
              <Link data-nav-key="pair" to={authPaths.signInWithAnotherDevice}>
                {authCopy.signin.qrButton}
              </Link>
            }
          />
          <AuthPolicyLinks />
        </div>
      </div>
    </div>
  )
}
