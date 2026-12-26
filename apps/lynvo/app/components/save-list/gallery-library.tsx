import { lazy, Suspense, useEffect, useMemo } from "react"

import { getGalleryGroups } from "~/features/links/media-artwork"
import type { SavedLinkListItem } from "~/features/links/types"

import { GallerySaveGrid } from "./gallery-save-grid"

const GalleryGroupBrowser = lazy(() =>
  import("./gallery-group-browser").then((module) => ({
    default: module.GalleryGroupBrowser,
  }))
)

interface GalleryLibraryProps {
  readonly links: Array<SavedLinkListItem>
  readonly openGroupKey: string | null
  readonly isLoading: boolean
  readonly onOpenItem: (itemUrl: string) => void
  readonly onOpenGroup: (groupKey: string) => void
  readonly onExitGroup: () => void
  readonly onMissingGroup: () => void
}

const GalleryLibrary = ({
  links,
  openGroupKey,
  isLoading,
  onOpenItem,
  onOpenGroup,
  onExitGroup,
  onMissingGroup,
}: GalleryLibraryProps) => {
  const groups = useMemo(() => getGalleryGroups(links), [links])
  const openGroup = groups.find((group) => group.key === openGroupKey)
  const isGroupMissing = openGroupKey !== null && !isLoading && !openGroup

  useEffect(() => {
    if (isGroupMissing) {
      onMissingGroup()
    }
  }, [isGroupMissing, onMissingGroup])

  return openGroup ? (
    <Suspense>
      <GalleryGroupBrowser
        group={openGroup}
        onExit={onExitGroup}
        onOpenItem={onOpenItem}
      />
    </Suspense>
  ) : (
    <GallerySaveGrid
      groups={groups}
      onOpenItem={onOpenItem}
      onOpenGroup={onOpenGroup}
    />
  )
}

export default GalleryLibrary
