import { useEffect, useState } from "react"

import type { LinkViewItem } from "~/features/links/types"

import { loadLinkFiles } from "./library"

type LinkFilesStatus = "ready" | "loading" | "failed"

export const useLinkFiles = (item: LinkViewItem | undefined) => {
  const missingId = item?.isMissingFiles ? item.id : undefined
  const [failedId, setFailedId] = useState<string>()

  useEffect(() => {
    if (missingId === undefined || missingId === failedId) {
      return undefined
    }
    let isWaiting = true
    loadLinkFiles([missingId]).catch((error: unknown) => {
      console.error("Unable to load the folder", error)
      if (isWaiting) {
        setFailedId(missingId)
      }
    })
    return () => {
      isWaiting = false
    }
  }, [missingId, failedId])

  const waitingStatus = failedId === missingId ? "failed" : "loading"
  const status: LinkFilesStatus =
    missingId === undefined ? "ready" : waitingStatus

  return { status, retry: () => setFailedId(undefined) }
}
