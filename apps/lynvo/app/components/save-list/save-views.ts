import { lazyRouteComponent } from "@tanstack/react-router"

import { getMediaView } from "~/features/site/settings/media-view-preference"
import { savePaths } from "~/lib/paths"
import { whenIdle } from "~/lib/when-idle"

import { GalleryGroupBrowser } from "./gallery-group-view"

export const GalleryLibrary = lazyRouteComponent(
  () => import("./gallery-library"),
  "GalleryLibrary"
)
export const SaveListBrowser = lazyRouteComponent(
  () => import("./save-list-browser"),
  "SaveListBrowser"
)
export const FinderBrowser = lazyRouteComponent(
  () => import("./finder-browser"),
  "FinderBrowser"
)

const loadViews = async (
  views: ReadonlyArray<{ preload?: () => Promise<void> | undefined }>
): Promise<void> => {
  await Promise.all(views.map((view) => view.preload?.()))
}

export const loadOpenView = (
  pathname: string,
  hasOpenGroup: boolean
): Promise<void> => {
  if (pathname.startsWith(savePaths.folderPrefix)) {
    return loadViews([FinderBrowser])
  }
  if (getMediaView() === "list") {
    return loadViews([SaveListBrowser])
  }
  return loadViews(
    hasOpenGroup ? [GalleryLibrary, GalleryGroupBrowser] : [GalleryLibrary]
  )
}

export const loadOtherViewsWhenIdle = (): void =>
  whenIdle(
    () => void loadViews([GalleryLibrary, GalleryGroupBrowser, FinderBrowser])
  )
