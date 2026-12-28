import { useEffect, useMemo } from "react"

import type { SavedLinkListItem } from "~/features/links/types"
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
  items: ReadonlyArray<SavedLinkListItem>,
  isPending: boolean
) => {
  const location = useAppLocation()
  const navigate = useAppNavigate()
  const savedLinkId = readSavedLinkId(location.pathname)
  const selectedItem = useMemo(
    () =>
      savedLinkId ? items.find((item) => item.id === savedLinkId) : undefined,
    [items, savedLinkId]
  )

  useEffect(() => {
    if (savedLinkId !== null && !isPending && !selectedItem) {
      void navigate(savePaths.root, { replace: true })
    }
  }, [isPending, navigate, savedLinkId, selectedItem])

  return {
    selectedItem,
    isFolderRoute: Boolean(savedLinkId),
    openSavedFolder: (itemUrl: string, scrollPosition: number) => {
      const savedLink = items.find((item) => item.url === itemUrl)
      if (savedLink?.id) {
        void navigate(
          `${savePaths.folderPrefix}${encodeURIComponent(savedLink.id)}`,
          {
            state: {
              ...createSaveListScrollLocationState(scrollPosition),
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
