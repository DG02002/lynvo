import { useCallback, useEffect } from "react"

import { getGalleryGroups } from "~/features/links/media-artwork"
import type { SavedLinkListItem } from "~/features/links/types"
import { highlightLink } from "~/features/links/use-link-actions"
import { useMediaView } from "~/features/site/settings/media-view-preference"
import { useAppLocation, useAppNavigate } from "~/lib/navigation"
import { SAVE_GROUP_SEARCH_PARAM, savePaths } from "~/lib/paths"
import { stringifySearchValues } from "~/lib/search-params"

import {
  createSaveListScrollLocationState,
  getSaveListScrollPosition,
} from "./use-save-list-fullscreen"

export const useGalleryGroupRoute = () => {
  const location = useAppLocation()
  const navigate = useAppNavigate()
  const isGalleryMediaView = useMediaView() === "gallery"
  const requestedGroupKey = new URLSearchParams(location.search).get(
    SAVE_GROUP_SEARCH_PARAM
  )
  const openGroupKey = isGalleryMediaView ? requestedGroupKey : null
  const isIgnoredGroupParam = Boolean(requestedGroupKey) && !isGalleryMediaView

  const clearGroupParam = useCallback(
    () => void navigate(savePaths.root, { replace: true }),
    [navigate]
  )
  useEffect(() => {
    if (isIgnoredGroupParam) {
      clearGroupParam()
    }
  }, [isIgnoredGroupParam, clearGroupParam])

  const savedScrollPosition = getSaveListScrollPosition(location.state) ?? 0
  const exitGroup = () =>
    void navigate(savePaths.root, {
      replace: true,
      state: createSaveListScrollLocationState(savedScrollPosition),
    })
  const openGroup = (groupKey: string, scrollPosition: number) =>
    void navigate(
      `${savePaths.root}${stringifySearchValues({ [SAVE_GROUP_SEARCH_PARAM]: groupKey })}`,
      { state: createSaveListScrollLocationState(scrollPosition) }
    )

  const showInLibrary = (
    { id, url }: SavedLinkListItem,
    links: ReadonlyArray<SavedLinkListItem>,
    scrollPosition: number
  ) => {
    if (!isGalleryMediaView) {
      clearGroupParam()
      highlightLink(id ?? url)
      return
    }
    const group = getGalleryGroups(links).find(({ items }) =>
      items.some((item) => item.url === url)
    )
    if (group && group.key !== openGroupKey) {
      openGroup(group.key, scrollPosition)
    }
  }

  return {
    isGalleryMediaView,
    openGroupKey,
    exitGroup,
    openGroup,
    clearGroupParam,
    showInLibrary,
  }
}
