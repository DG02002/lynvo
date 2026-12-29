import { useRef } from "react"

import { Link } from "~/components/app-link"
import { DeviceLoginQr } from "~/components/auth/device-login-qr"
import { LynvoLink } from "~/components/lynvo-link"
import { Button } from "~/components/ui/button"
import {
  useBackKey,
  useSpatialNavigation,
} from "~/hooks/use-spatial-navigation"
import { useAppNavigate } from "~/lib/navigation"
import { authPaths, policyPaths } from "~/lib/paths"

export const SignInWithAnotherDevicePage = () => {
  const navigate = useAppNavigate()
  useBackKey(() => void navigate(authPaths.signIn))
  const containerRef = useRef<HTMLDivElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "sign-in-with-another-device" })
  return (
    <div
      ref={containerRef}
      data-device-sign-in-page
      className="mx-auto flex w-full max-w-md flex-col"
    >
      <div
        data-device-sign-in-content
        className="flex-1 py-6 pb-16 md:py-8 md:pb-8"
      >
        <div data-device-sign-in-stack className="flex flex-col gap-6">
          <div
            data-device-sign-in-intro
            className="flex flex-col gap-4 text-center"
          >
            <LynvoLink className="text-lg font-medium text-foreground no-underline hover:text-foreground hover:no-underline focus-visible:no-underline" />
            <h1 className="text-4xl font-normal">Sign in on this device</h1>
            <p className="text-balance text-lg text-muted-foreground">
              On a device where you’re already signed in to Lynvo, scan the QR
              code below.
            </p>
          </div>

          <div
            data-device-sign-in-qr-region
            className="mx-auto flex w-full max-w-sm justify-center"
          >
            <DeviceLoginQr />
          </div>

          <div data-device-sign-in-back className="mx-auto w-full max-w-sm">
            <Button
              variant="secondary"
              className="h-13.5 w-full"
              nativeButton={false}
              render={
                <Link data-nav-back to={authPaths.signIn}>
                  Back to sign in
                </Link>
              }
            />
          </div>

          <div
            data-device-sign-in-policies
            className="mt-3 hidden space-x-1 text-center text-xs text-muted-foreground md:block"
          >
            <Link
              to={policyPaths.termsOfUse}
              className="underline underline-offset-4"
            >
              Terms of use
            </Link>
            <span> | </span>
            <Link
              to={policyPaths.privacyPolicy}
              className="underline underline-offset-4"
            >
              Privacy policy
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
