import { Refresh01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useEffect, useState } from "react"

import { Button } from "~/components/ui/button"
import { createDevicePairing } from "~/lib/device-pairing"
import { useExternalStore } from "~/lib/external-store"

import { DeviceVerificationCode } from "./auth-form-parts"
import { QrCode } from "./qr-code"

const DeviceLoginLoading = ({ label }: { label: string }) => (
  <div
    data-device-login-state="loading"
    className="flex flex-col items-center justify-center gap-6 p-10 text-center"
    role="status"
  >
    <span className="text-sm text-muted-foreground">{label}</span>
    <div
      aria-hidden="true"
      className="loading-skeleton-pulse size-44 rounded-xl bg-muted"
    />
    <div
      aria-hidden="true"
      className="loading-skeleton-pulse h-8 w-48 rounded-md bg-muted"
    />
  </div>
)

export const DeviceLoginQr = () => {
  const [pairing, setPairing] = useState(createDevicePairing)
  const state = useExternalStore(pairing.store)

  useEffect(() => pairing.start(), [pairing])

  if (state.phase === "loading") {
    return <DeviceLoginLoading label="Creating activation code…" />
  }

  if (state.phase === "approved") {
    return <DeviceLoginLoading label="Signing in…" />
  }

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
      <div data-device-login-qr-image>
        <QrCode
          value={`${window.location.origin}/auth/device?user_code=${state.code}`}
          size={180}
          bgColor="#ffffff"
          fgColor="#000000"
        />
      </div>

      <div
        data-device-login-code
        className="flex flex-col items-center gap-2 text-center"
      >
        <p className="text-sm text-muted-foreground">
          Confirm that the same activation code appears on the other device.
        </p>
        <DeviceVerificationCode code={state.code} />
      </div>
    </div>
  )
}
