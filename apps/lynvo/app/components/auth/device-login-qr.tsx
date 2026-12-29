import { Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useState } from "react"

import { Button } from "~/components/ui/button"
import { getIsTvBroAndroidTv } from "~/lib/client-profile"
import { createDevicePairing } from "~/lib/device-pairing"
import { useExternalStore } from "~/lib/external-store"

import { DeviceVerificationCode } from "./auth-form-parts"
import { QrCode } from "./qr-code"

export const DeviceLoginQr = () => {
  const [pairing, setPairing] = useState(createDevicePairing)
  const state = useExternalStore(pairing.store)

  useEffect(() => pairing.start(), [pairing])

  if (state.phase === "expired" || state.phase === "error") {
    return (
      <div
        data-device-login-state={state.phase}
        className="flex flex-col items-center justify-center gap-4 p-6 text-center"
      >
        <p className="text-destructive">
          {state.phase === "expired"
            ? "Code expired. Generate a new code."
            : state.message}
        </p>
        <Button
          ref={(button) => {
            if (getIsTvBroAndroidTv()) {
              button?.focus()
            }
          }}
          data-nav-key="new-code"
          onClick={() => setPairing(createDevicePairing())}
          variant="outline"
          size="sm"
        >
          <HugeiconsIcon icon={Refresh01Icon} className="mr-2 size-4" />
          Generate new code
        </Button>
      </div>
    )
  }

  return (
    <div
      data-device-login-qr
      className="flex flex-col items-center gap-6 text-center"
    >
      <div
        data-device-login-qr-image
        className="flex size-45 items-center justify-center"
      >
        {state.phase === "pending" ? (
          <QrCode
            value={`${window.location.origin}/auth/device?user_code=${state.code}`}
            size={180}
            bgColor="#ffffff"
            fgColor="#000000"
          />
        ) : (
          <div className="size-full rounded-xl bg-muted" />
        )}
      </div>

      <div
        data-device-login-code
        className="flex flex-col items-center gap-2 text-center"
      >
        <p className="min-h-10 text-sm text-muted-foreground" role="status">
          {caption[state.phase]}
        </p>
        <DeviceVerificationCode
          code={state.phase === "pending" ? state.code : ""}
        />
      </div>
    </div>
  )
}

const caption = {
  loading: "Creating activation code…",
  approved: "Signing in…",
  pending: "Confirm that the same activation code appears on the other device.",
}
