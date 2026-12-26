import { Link } from "react-router"

import { DeviceLoginQr } from "~/components/auth/device-login-qr"
import { LynvoLink } from "~/components/lynvo-link"
import { Button } from "~/components/ui/button"
import { authPaths, policyPaths } from "~/lib/paths"
import { useViewTransition } from "~/lib/use-client-profile"

export function meta() {
  return [
    { title: "Sign in on this device | Lynvo" },
    {
      name: "description",
      content: "Scan a QR code to sign in to Lynvo from another device.",
    },
  ]
}

export default function SignInWithAnotherDevice() {
  const viewTransition = useViewTransition()

  return (
    <div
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
                <Link
                  prefetch="intent"
                  to={authPaths.signIn}
                  viewTransition={viewTransition}
                >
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
              prefetch="intent"
              to={policyPaths.termsOfUse}
              viewTransition={viewTransition}
              className="underline underline-offset-4"
            >
              Terms of use
            </Link>
            <span> | </span>
            <Link
              prefetch="intent"
              to={policyPaths.privacyPolicy}
              viewTransition={viewTransition}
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
