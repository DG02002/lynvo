import { nonempty, struct } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import React from "react"

import { requestSameOrigin } from "~/lib/api/client"
import { VERSION_WATCH_INTERVAL_MS } from "~/lib/constants"

const versionResponseSchema = struct({
  buildTime: nonempty,
})

type VersionWatcherProps = {
  buildTime: string
}

export function VersionWatcher({ buildTime }: VersionWatcherProps) {
  const [deployedBuildTime, setDeployedBuildTime] = React.useState<
    string | undefined
  >(undefined)

  React.useEffect(() => {
    let didCancel = false
    const checkVersion = async () => {
      try {
        const response = await requestSameOrigin("/api/version", {
          includeSessionIdentityHeaders: false,
          headers: { Accept: "application/json" },
        })
        if (!response.ok) {
          throw new Error("Unable to check the current version")
        }
        const result = versionResponseSchema.decode(await response.json())
        if (!result.ok) {
          throw new Error("The version endpoint returned an invalid response")
        }
        if (!didCancel) {
          setDeployedBuildTime(result.success.buildTime)
        }
      } catch (error) {
        console.error(error)
      }
    }
    void checkVersion()
    const intervalId = window.setInterval(
      () => void checkVersion(),
      VERSION_WATCH_INTERVAL_MS
    )
    return () => {
      didCancel = true
      window.clearInterval(intervalId)
    }
  }, [])

  React.useEffect(() => {
    if (deployedBuildTime && deployedBuildTime !== buildTime) {
      window.location.reload()
    }
  }, [deployedBuildTime, buildTime])

  return null
}
