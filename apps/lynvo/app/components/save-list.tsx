import { useMemo, useState } from "react"
import type { ReactNode } from "react"
import { useLocation } from "react-router"

import { AddPluginDomainAlertDialog } from "~/components/links/add-plugin-domain-alert-dialog"
import { GalleryGroupBrowser } from "~/components/save-list/gallery-group-browser"
import { GallerySaveGrid } from "~/components/save-list/gallery-save-grid"
import { SaveListBrowser } from "~/components/save-list/save-list-browser"
import { SaveListImmersiveLoadingState } from "~/components/save-list/save-list-state"
import { useGalleryGroupRoute } from "~/components/save-list/use-gallery-group-route"
import { useSaveFolderRoute } from "~/components/save-list/use-save-folder-route"
import {
  getSaveListScrollPosition,
  useSaveListFullscreen,
} from "~/components/save-list/use-save-list-fullscreen"
import { LinkInputSection } from "~/components/send-link/link-input-section"
import { LinkSelectionDialog } from "~/components/send-link/link-selection-dialog"
import type { GalleryGroup } from "~/features/links/media-artwork"
import type { LinkViewItem, SavedLinkListItem } from "~/features/links/types"
import { useLinkActions } from "~/features/links/use-link-actions"
import { useLinks } from "~/features/links/use-links"
import type { InitialSnapshotMeta } from "~/features/links/use-links"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

import { SaveListSessionProvider } from "./save-list/save-list-session"

declare global {
  interface SaveListProps {
    readonly initialItems?: Array<LinkViewItem>
    readonly initialSnapshotMeta?: InitialSnapshotMeta
  }
}

interface SaveListContentOptions {
  readonly isGroupRoute: boolean
  readonly openGalleryGroup: GalleryGroup | undefined
  readonly isGalleryMediaView: boolean
  readonly isFolderRoute: boolean
  readonly galleryGroups: ReadonlyArray<GalleryGroup> | undefined
  readonly links: Array<SavedLinkListItem>
  readonly selectedItemUrl: string | null
  readonly openSavedFolder: (itemUrl: string) => void
  readonly closeSavedFolder: () => void
  readonly onExitGroup: () => void
  readonly onOpenGroup: (groupKey: string) => void
}

const renderSaveListContent = ({
  isGroupRoute,
  openGalleryGroup,
  isGalleryMediaView,
  isFolderRoute,
  galleryGroups,
  links,
  selectedItemUrl,
  openSavedFolder,
  closeSavedFolder,
  onExitGroup,
  onOpenGroup,
}: SaveListContentOptions): ReactNode => {
  if (isGroupRoute && openGalleryGroup) {
    return (
      <GalleryGroupBrowser
        group={openGalleryGroup}
        onExit={onExitGroup}
        onOpenItem={openSavedFolder}
      />
    )
  }

  if (isGalleryMediaView && !isFolderRoute && galleryGroups) {
    return (
      <GallerySaveGrid
        groups={galleryGroups}
        onOpenItem={openSavedFolder}
        onOpenGroup={onOpenGroup}
      />
    )
  }

  return (
    <SaveListBrowser
      items={links}
      selectedItemUrl={selectedItemUrl}
      onSelectedItemUrlChange={(itemUrl) =>
        itemUrl ? openSavedFolder(itemUrl) : closeSavedFolder()
      }
    />
  )
}

const SaveList = ({ initialItems, initialSnapshotMeta }: SaveListProps) => {
  const location = useLocation()
  const isTvBroSaveInputHidden = useIsTvBroAndroidTv()
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const hasInitialItems = initialItems !== undefined
  const resolvedInitialSnapshotMeta = useMemo<InitialSnapshotMeta>(
    () => ({
      hasRouteSnapshot:
        initialSnapshotMeta?.hasRouteSnapshot ?? hasInitialItems,
      dataVersion: initialSnapshotMeta?.dataVersion,
    }),
    [
      hasInitialItems,
      initialSnapshotMeta?.dataVersion,
      initialSnapshotMeta?.hasRouteSnapshot,
    ]
  )
  const { links, actions, isLoading, isHydrating } = useLinks({
    initialItems,
    initialSnapshotMeta: resolvedInitialSnapshotMeta,
  })
  const isPending = isHydrating || isLoading
  const { selectedItemUrl, isFolderRoute, openSavedFolder, closeSavedFolder } =
    useSaveFolderRoute(links, isPending)
  const {
    input,
    isSaving,
    extractingItems,
    linkItemActions,
    selectionDialog,
    pluginDomainDialog,
  } = useLinkActions({
    links,
    linkActions: actions,
    setHighlightedId,
  })
  const {
    isGalleryMediaView,
    galleryGroups,
    openGalleryGroup,
    isGroupRoute,
    isImmersiveRoute,
    exitGroup,
    openGroup,
  } = useGalleryGroupRoute({ links, isFolderRoute, isPending })

  const { getRememberedScrollPosition, rememberScrollPosition } =
    useSaveListFullscreen(
      isImmersiveRoute,
      getSaveListScrollPosition(location.state)
    )
  const openSavedFolderFromLibrary = (itemUrl: string) => {
    rememberScrollPosition()
    openSavedFolder(itemUrl, getRememberedScrollPosition())
  }
  const openGroupFromLibrary = (groupKey: string) => {
    rememberScrollPosition()
    openGroup(groupKey, getRememberedScrollPosition())
  }
  const savedUrls = useMemo(
    () => new Set(links.map((link) => link.url)),
    [links]
  )
  if (isImmersiveRoute && isPending) {
    // Keep the route's back action visible while the saved-link snapshot loads.
    return (
      <SaveListImmersiveLoadingState
        onNavigateBack={isGroupRoute ? exitGroup : closeSavedFolder}
        kind={isGroupRoute ? "gallery-group" : "folder"}
      />
    )
  }

  return (
    <div
      className={cn(
        "flex min-h-[calc(100vh-4rem)] w-full flex-col overflow-x-hidden",
        isImmersiveRoute
          ? "fixed inset-0 min-h-svh max-w-none gap-0 overflow-hidden bg-background"
          : cn(PAGE_GUTTER_CLASS, "gap-6 py-8 md:py-12")
      )}
    >
      {!isImmersiveRoute && !isTvBroSaveInputHidden && (
        <div className="w-full">
          <LinkInputSection
            url={input.url}
            setUrl={input.setUrl}
            onSave={(url) => void input.handleSave(url)}
            isSaving={isSaving}
            extractionPreview={input.extractionPreview}
            error={input.error}
            setError={input.setError}
            savedUrls={savedUrls}
          />
        </div>
      )}

      <SaveListSessionProvider
        actions={linkItemActions}
        extractingItems={extractingItems}
        highlightedId={highlightedId}
        isHydrating={isHydrating}
        shouldShowRowPosters={isGalleryMediaView}
      >
        <div className="w-full">
          {renderSaveListContent({
            isGroupRoute,
            openGalleryGroup,
            isGalleryMediaView,
            isFolderRoute,
            galleryGroups,
            links,
            selectedItemUrl,
            openSavedFolder: openSavedFolderFromLibrary,
            closeSavedFolder,
            onExitGroup: exitGroup,
            onOpenGroup: openGroupFromLibrary,
          })}
        </div>
      </SaveListSessionProvider>

      <LinkSelectionDialog
        open={selectionDialog.state.open}
        onOpenChange={selectionDialog.setOpen}
        links={selectionDialog.state.links}
        onConfirm={(selected) =>
          void selectionDialog.confirmSelection(selected)
        }
        onExpandFolder={selectionDialog.expandFolder}
        pluginIcon={selectionDialog.display.pluginIcon}
        pluginName={selectionDialog.display.pluginName}
        pageTitle={selectionDialog.display.pageTitle}
        audioInfo={selectionDialog.display.audioInfo}
      />
      <AddPluginDomainAlertDialog
        suggestion={pluginDomainDialog.suggestion}
        isAdding={pluginDomainDialog.isAdding}
        onAdd={(credentials) => void pluginDomainDialog.add(credentials)}
        onDismiss={pluginDomainDialog.dismiss}
      />
    </div>
  )
}

export default SaveList
