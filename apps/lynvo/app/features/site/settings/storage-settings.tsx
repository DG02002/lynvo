import { Alert01Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { useId, useState } from "react"

import { ConfirmationAlertDialog } from "~/components/confirmation-alert-dialog"
import { LoadErrorRetry } from "~/components/load-error-retry"
import { Button } from "~/components/ui/button"
import { Progress } from "~/components/ui/progress"
import {
  Select,
  SelectGroup,
  SelectItem,
  SelectValue,
} from "~/components/ui/select"
import { useAsyncResource } from "~/hooks/use-async-resource"
import {
  clearSavedLinksOverHttp,
  previewStorageRetention,
  readStorageSettings,
  updateStorageRetention,
} from "~/lib/settings/storage-http"
import {
  showErrorToast,
  showSuccessToast,
  showWarningToast,
} from "~/lib/toast-notifications"
import { useMinuteTimeBucket } from "~/lib/use-coarse-time-bucket"
import { getUserFacingErrorMessage } from "~/lib/user-facing-error"

import { getSettingsDataCacheKey } from "./settings-data-cache"
import {
  SettingsPanel,
  SettingsLoadingBars,
  SettingsList,
  SettingsRow,
  SettingsRowInfo,
  SettingsSelectContent,
  SettingsSelectTrigger,
} from "./settings-layout"

const formatBytes = (bytes: number) => {
  if (bytes < 1024) {
    return `${bytes} B`
  }

  const units = ["KB", "MB", "GB"] as const
  let value = bytes / 1024
  let unitIndex = 0

  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024
    unitIndex += 1
  }

  const digits = value >= 10 ? 1 : 2
  return `${value.toFixed(digits)} ${units[unitIndex]}`
}

export function StorageSettings({ userId }: { userId?: string }) {
  const timeBucket = useMinuteTimeBucket()
  const retentionLabelId = useId()
  const {
    data: usage,
    error,
    isLoading,
    reload,
    retry,
  } = useAsyncResource(() => readStorageSettings(), [timeBucket], {
    cacheKey: userId ? getSettingsDataCacheKey("storage", userId) : undefined,
  })
  const [isUpdatingRetention, setIsUpdatingRetention] = useState(false)
  const [isClearingLinks, setIsClearingLinks] = useState(false)
  const [isClearLinksDialogOpen, setIsClearLinksDialogOpen] = useState(false)
  const [pendingRetention, setPendingRetention] = useState<{
    days: number
    expiredLinkCount: number
  } | null>(null)

  if (!usage) {
    return (
      <SettingsPanel>
        {error !== undefined ? (
          <SettingsList>
            <SettingsRow className="flex-col items-stretch gap-3 py-2">
              <LoadErrorRetry
                isRetrying={isLoading}
                message={getUserFacingErrorMessage(
                  error,
                  "Storage settings couldn’t be loaded just now. Check the connection, then try again."
                )}
                onRetry={() => void retry()}
              />
            </SettingsRow>
          </SettingsList>
        ) : (
          <div
            aria-label="Loading storage usage"
            className="flex flex-col gap-2"
            role="status"
          >
            <SettingsLoadingBars titleWidth="sm" />
          </div>
        )}
      </SettingsPanel>
    )
  }

  const usagePercent = (usage.enforcedBytes / usage.storageLimitBytes) * 100
  const progressPercent = Math.min(usagePercent, 100)
  const retentionValue = `${usage.retentionDays} days`

  const handleRetentionChange = async (value: string | null) => {
    if (!value) {
      return
    }
    const days = Number(value)
    try {
      const preview = await previewStorageRetention(days)
      if (preview.expiredLinkCount > 0) {
        setPendingRetention({
          days,
          expiredLinkCount: preview.expiredLinkCount,
        })
        return
      }
      await applyRetentionChange(days, false)
    } catch (previewError) {
      showErrorToast({
        title: "Couldn’t check the auto-delete period",
        description: getUserFacingErrorMessage(
          previewError,
          "The auto-delete period couldn’t be checked. Try again."
        ),
      })
    }
  }

  const applyRetentionChange = async (
    days: number,
    deleteExpiredLinks: boolean
  ) => {
    setIsUpdatingRetention(true)
    try {
      const result = await updateStorageRetention({ days, deleteExpiredLinks })
      await reload()
      if (result.deletedLinks > 0) {
        showSuccessToast({
          title: `Deleted ${result.deletedLinks} old saved ${
            result.deletedLinks === 1 ? "link" : "links"
          }`,
          description: "The auto-delete period was updated.",
        })
      } else {
        showSuccessToast({
          title: "Auto-delete period updated",
          description: `Saved links older than ${days} ${
            days === 1 ? "day" : "days"
          } are removed automatically.`,
        })
      }
      setPendingRetention(null)
    } catch (updateError) {
      showErrorToast({
        title: "Couldn’t update the auto-delete period",
        description: getUserFacingErrorMessage(
          updateError,
          "The auto-delete period couldn’t be updated. Try again."
        ),
      })
    } finally {
      setIsUpdatingRetention(false)
    }
  }

  const handleClearLinks = async () => {
    setIsClearingLinks(true)
    try {
      const result = await clearSavedLinksOverHttp()
      await reload()
      setIsClearLinksDialogOpen(false)
      if (result.deletedLinks > 0) {
        showSuccessToast({
          title: `Deleted ${result.deletedLinks} saved ${
            result.deletedLinks === 1 ? "link" : "links"
          }`,
          description: "All saved links were permanently removed.",
        })
      } else {
        showWarningToast({
          title: "No saved links to delete",
          description: "There were no saved links left on the account.",
        })
      }
    } catch (clearLinksError) {
      showErrorToast({
        title: "Couldn’t delete saved links",
        description: getUserFacingErrorMessage(
          clearLinksError,
          "Saved links couldn’t be removed. Try again."
        ),
      })
    } finally {
      setIsClearingLinks(false)
    }
  }

  return (
    <SettingsPanel>
      <div className="flex flex-col gap-6">
        {error !== undefined && (
          <SettingsList>
            <SettingsRow className="flex-col items-stretch gap-3 py-2">
              <LoadErrorRetry
                isRetrying={isLoading}
                message={getUserFacingErrorMessage(
                  error,
                  "Storage settings couldn’t be refreshed just now. Check the connection, then try again."
                )}
                onRetry={() => void retry()}
              />
            </SettingsRow>
          </SettingsList>
        )}
        <div className="flex flex-col gap-2">
          <span className="text-sm font-normal tabular-nums text-foreground">
            {formatBytes(usage.enforcedBytes)} of{" "}
            {formatBytes(usage.storageLimitBytes)} used
          </span>
          <Progress value={progressPercent} />
        </div>

        <SettingsList>
          <SettingsRow>
            <SettingsRowInfo
              label="Delete saved links after"
              labelId={retentionLabelId}
            />
            <Select
              value={String(usage.retentionDays)}
              onValueChange={(value) => void handleRetentionChange(value)}
              disabled={isUpdatingRetention}
            >
              <SettingsSelectTrigger aria-labelledby={retentionLabelId}>
                <SelectValue>{retentionValue}</SelectValue>
              </SettingsSelectTrigger>
              <SettingsSelectContent align="end">
                <SelectGroup>
                  {usage.retentionDayOptions.map((days) => (
                    <SelectItem key={days} value={String(days)}>
                      {days} days
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SettingsSelectContent>
            </Select>
          </SettingsRow>
          <SettingsRow>
            <SettingsRowInfo label="Delete all links" />
            <Button
              variant="destructive-outline"
              className="shrink-0"
              disabled={isClearingLinks || usage.savedLinkCount === 0}
              onClick={() => setIsClearLinksDialogOpen(true)}
            >
              Delete all
            </Button>
          </SettingsRow>
        </SettingsList>
      </div>
      <ConfirmationAlertDialog
        open={isClearLinksDialogOpen}
        onOpenChange={setIsClearLinksDialogOpen}
        title="Delete all saved links?"
        media={
          <HugeiconsIcon
            icon={Alert01Icon}
            className="mx-auto size-16 text-destructive"
          />
        }
        description="This permanently removes every saved link and everything inside it from the account. This cannot be undone."
        confirmLabel="Delete all saved links"
        confirmVariant="destructive"
        pending={isClearingLinks}
        onConfirm={() => void handleClearLinks()}
      />
      <ConfirmationAlertDialog
        open={pendingRetention !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingRetention(null)
          }
        }}
        title="Delete older links?"
        description={
          <>
            Changing auto-delete to {pendingRetention?.days} days will
            permanently remove {pendingRetention?.expiredLinkCount} saved{" "}
            {pendingRetention?.expiredLinkCount === 1 ? "link" : "links"} from
            the account. This cannot be undone.
          </>
        }
        confirmLabel="Delete older links"
        confirmVariant="destructive"
        pending={isUpdatingRetention}
        onConfirm={() => {
          if (pendingRetention) {
            void applyRetentionChange(pendingRetention.days, true)
          }
        }}
      />
    </SettingsPanel>
  )
}
