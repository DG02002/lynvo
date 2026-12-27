import { LoadErrorRetry } from "~/components/load-error-retry"
import { useResource } from "~/lib/resource"
import type { Resource } from "~/lib/resource"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { SettingsLoadingBars, SettingsRow } from "./settings-layout"

interface SettingsLoadStateProps<Value> {
  readonly resource: Resource<Value>
  readonly loadingLabel?: string
  readonly failure: string
}

export const SettingsLoadState = <Value,>({
  resource,
  loadingLabel,
  failure,
}: SettingsLoadStateProps<Value>) => {
  const { data, error, isLoading } = useResource(resource)
  if (data !== undefined) {
    return null
  }
  if (error !== undefined) {
    return (
      <SettingsRow>
        <LoadErrorRetry
          isRetrying={isLoading}
          message={getUserFacingErrorMessage(error, failure)}
          onRetry={() => void resource.retry()}
        />
      </SettingsRow>
    )
  }
  return loadingLabel ? (
    <SettingsRow role="status" aria-label={loadingLabel}>
      <SettingsLoadingBars className="w-full" titleWidth="sm" />
    </SettingsRow>
  ) : null
}
