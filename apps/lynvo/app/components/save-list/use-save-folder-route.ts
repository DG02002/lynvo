import { useEffect, useMemo } from "react"

import type { LinkListItem, SavedLinkListItem } from "~/features/links/types"
import { useAppLocation, useAppNavigate } from "~/lib/navigation"
import { savePaths } from "~/lib/paths"

import {
  createSaveListScrollLocationState,
  getSaveListReturnTo,
  getSaveListScrollPosition,
} from "./use-save-list-fullscreen"

const readSavedLinkId = (pathname: string): string | null => {
  if (!pathname.startsWith(savePaths.folderPrefix)) {
    return null
  }
  try {
    return decodeURIComponent(pathname.slice(savePaths.folderPrefix.length))
  } catch {
    return ""
  }
}

export const useSaveFolderRoute = (
  items: Array<LinkListItem>,
  isPending: boolean
) => {
  const location = useAppLocation()
  const navigate = useAppNavigate()
  const savedLinkId = readSavedLinkId(location.pathname)
  const selectedItemUrl = useMemo(() => {
    if (!savedLinkId) {
      return null
    }
    return (
      items.find((item) => item.kind === "saved" && item.id === savedLinkId)
        ?.url ?? null
    )
  }, [items, savedLinkId])

  useEffect(() => {
    if (savedLinkId !== null && !isPending && !selectedItemUrl) {
      void navigate(savePaths.root, { replace: true })
    }
  }, [isPending, navigate, savedLinkId, selectedItemUrl])

  return {
    selectedItemUrl,
    isFolderRoute: Boolean(savedLinkId),
    openSavedFolder: (itemUrl: string, scrollPosition: number) => {
      const savedLink = items.find(
        (item): item is SavedLinkListItem =>
          item.kind === "saved" && item.url === itemUrl && item.id !== undefined
      )
      if (savedLink?.id) {
        void navigate(
          `${savePaths.folderPrefix}${encodeURIComponent(savedLink.id)}`,
          {
            state: {
              ...createSaveListScrollLocationState(scrollPosition),
              // Back must return to the page the folder was opened from — the
              // group view when that is where the user came from.
              lynvoSaveListReturnTo: `${location.pathname}${location.search}`,
            },
          }
        )
      }
    },
    closeSavedFolder: () =>
      void navigate(getSaveListReturnTo(location.state) ?? savePaths.root, {
        replace: true,
        state: createSaveListScrollLocationState(
          getSaveListScrollPosition(location.state) ?? 0
        ),
      }),
  }
}
