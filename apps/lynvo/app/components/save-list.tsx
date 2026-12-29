import { lazyRouteComponent } from "@tanstack/react-router"
import { useEffect, useMemo } from "react"

import { LazyWhen } from "~/components/lazy-when"
import {
  SaveListFolderFailedState,
  SaveListImmersiveLoadingState,
} from "~/components/save-list/save-list-state"
import {
  FinderBrowser,
  GalleryLibrary,
  loadOtherViewsWhenIdle,
  SaveListBrowser,
} from "~/components/save-list/save-views"
import { useGalleryGroupRoute } from "~/components/save-list/use-gallery-group-route"
import { useSaveFolderRoute } from "~/components/save-list/use-save-folder-route"
import {
  getSaveListScrollPosition,
  useSaveListFullscreen,
} from "~/components/save-list/use-save-list-fullscreen"
import { FolderAddLink } from "~/components/send-link/folder-add-link"
import { LinkInputSection } from "~/components/send-link/link-input-section"
import { getItemTitle } from "~/features/links/episode-listing"
import type { LinkListItem } from "~/features/links/types"
import {
  highlightLink,
  useLinkActions,
  useSaveDialogs,
} from "~/features/links/use-link-actions"
import { useLinkFiles, useLinks } from "~/features/links/use-links"
import { BACK_DISMISS_PRIORITY, useBackDismiss } from "~/hooks/use-back-dismiss"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { useAppLocation } from "~/lib/navigation"
import { takeSavedLinkId } from "~/lib/shared-link"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

import { SaveListSessionProvider } from "./save-list/save-list-session"

const AddPluginDomainAlertDialog = lazyRouteComponent(
  () => import("~/components/links/add-plugin-domain-alert-dialog"),
  "AddPluginDomainAlertDialog"
)
const LinkSelectionDialog = lazyRouteComponent(
  () => import("~/components/send-link/link-selection-dialog"),
  "LinkSelectionDialog"
)

const useHighlightedSavedLink = () => {
  useEffect(() => {
    const savedLinkId = takeSavedLinkId()
    if (savedLinkId) {
      highlightLink(savedLinkId)
    }
  }, [])
}

const getLoadingRows = (
  gallery: boolean,
  group: string | null,
  item: LinkListItem | undefined | null
) => {
  if (!gallery) {
    return "compact"
  }
  const identity = item?.card?.identity
  const season =
    group !== null
      ? /^tv:.*:S\d+(?::\d*)?$/u.test(group)
      : identity?.mediaKind === "tv" && identity.seasonNumber !== undefined
  return season ? "episode" : undefined
}

const getShellProps = (isImmersiveRoute: boolean) => ({
  "data-library-shell": isImmersiveRoute ? undefined : "",
  "data-immersive-shell": isImmersiveRoute ? "" : undefined,
  className: cn(
    "flex min-h-[calc(100vh-4rem)] w-full flex-col overflow-x-hidden",
    isImmersiveRoute
      ? "fixed inset-0 min-h-svh max-w-none gap-0 overflow-hidden bg-background"
      : cn(PAGE_GUTTER_CLASS, "gap-6 py-8 md:py-12")
  ),
})

export const SaveList = () => {
  const location = useAppLocation()
  const isTvBroSaveInputHidden = useIsTvBroAndroidTv()
  const { links, isLoading } = useLinks()
  const { selectedItem, isFolderRoute, openSavedFolder, closeSavedFolder } =
    useSaveFolderRoute(links, isLoading)
  const folderFiles = useLinkFiles(selectedItem)
  const { input, linkItemActions } = useLinkActions()
  useHighlightedSavedLink()
  useEffect(loadOtherViewsWhenIdle, [])
  const {
    isGalleryMediaView,
    openGroupKey,
    exitGroup,
    openGroup,
    clearGroupParam,
    showInLibrary,
  } = useGalleryGroupRoute()
  const isGroupRoute = openGroupKey !== null
  const isImmersiveRoute = isFolderRoute || isGroupRoute

  const { getRememberedScrollPosition, prepareImmersiveNavigation } =
    useSaveListFullscreen(
      isImmersiveRoute,
      getSaveListScrollPosition(location.state)
    )
  const openSavedFolderFromLibrary = (itemUrl: string) => {
    prepareImmersiveNavigation()
    openSavedFolder(itemUrl, getRememberedScrollPosition())
  }
  const openGroupFromLibrary = (groupKey: string) => {
    prepareImmersiveNavigation()
    openGroup(groupKey, getRememberedScrollPosition())
  }
  const linkInput = {
    onSave: (url?: string) => void input.saveLink(url),
    isSaving: input.isSaving,
    error: input.error,
    setError: input.setError,
    savedUrls: useMemo(() => new Set(links.map((link) => link.url)), [links]),
  }
  if (selectedItem && folderFiles.status === "failed") {
    return (
      <div {...getShellProps(isImmersiveRoute)}>
        <SaveListFolderFailedState
          title={getItemTitle(selectedItem)}
          onNavigateBack={closeSavedFolder}
          onRetry={folderFiles.retry}
        />
      </div>
    )
  }
  if (isImmersiveRoute && (isLoading || folderFiles.status === "loading")) {
    return (
      <div {...getShellProps(isImmersiveRoute)}>
        <SaveListImmersiveLoadingState
          title={selectedItem ? getItemTitle(selectedItem) : undefined}
          rows={getLoadingRows(isGalleryMediaView, openGroupKey, selectedItem)}
          savedArtwork={isGalleryMediaView ? selectedItem?.artwork : undefined}
          onNavigateBack={isGroupRoute ? exitGroup : closeSavedFolder}
          kind={isGroupRoute ? "gallery-group" : "folder"}
        />
      </div>
    )
  }

  return (
    <div {...getShellProps(isImmersiveRoute)}>
      {!isImmersiveRoute && !isTvBroSaveInputHidden && (
        <div data-save-link-input className="mb-8 w-full">
          <LinkInputSection {...linkInput} />
        </div>
      )}

      <SaveListSessionProvider
        actions={linkItemActions}
        isLoading={isLoading}
        shouldShowRowPosters={isGalleryMediaView}
      >
        <div
          data-library={isImmersiveRoute ? undefined : ""}
          className="w-full"
        >
          {selectedItem && (
            <FinderBrowser
              key={selectedItem.url}
              item={selectedItem}
              onExit={closeSavedFolder}
            />
          )}
          {!isFolderRoute &&
            (isGalleryMediaView ? (
              <GalleryLibrary
                links={links}
                openGroupKey={openGroupKey}
                isLoading={isLoading}
                onOpenItem={openSavedFolderFromLibrary}
                onOpenGroup={openGroupFromLibrary}
                onExitGroup={exitGroup}
                onMissingGroup={clearGroupParam}
              />
            ) : (
              <SaveListBrowser
                items={links}
                onOpenItem={openSavedFolderFromLibrary}
              />
            ))}
        </div>
      </SaveListSessionProvider>

      {isImmersiveRoute && !isTvBroSaveInputHidden && (
        <FolderAddLink
          links={links}
          savedLinkId={input.savedLinkId}
          input={linkInput}
          actions={linkItemActions}
          onOpenFolder={(itemUrl) =>
            openSavedFolder(itemUrl, getRememberedScrollPosition())
          }
          onOpenMedia={(item) =>
            showInLibrary(item, links, getRememberedScrollPosition())
          }
        />
      )}
      <SaveDialogs />
    </div>
  )
}
const SaveDialogs = () => {
  const { selectionDialog, pluginDomainDialog } = useSaveDialogs()
  useBackDismiss(
    selectionDialog.state.open,
    () => selectionDialog.setOpen(false),
    BACK_DISMISS_PRIORITY.dialog
  )
  useBackDismiss(
    pluginDomainDialog.suggestion !== null,
    pluginDomainDialog.dismiss,
    BACK_DISMISS_PRIORITY.dialog
  )
  return (
    <>
      <LazyWhen
        part={LinkSelectionDialog}
        isNeeded={selectionDialog.state.open}
      >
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
      </LazyWhen>
      <LazyWhen
        part={AddPluginDomainAlertDialog}
        isNeeded={pluginDomainDialog.suggestion !== null}
      >
        <AddPluginDomainAlertDialog
          suggestion={pluginDomainDialog.suggestion}
          isAdding={pluginDomainDialog.isAdding}
          onAdd={(credentials) => void pluginDomainDialog.add(credentials)}
          onDismiss={pluginDomainDialog.dismiss}
        />
      </LazyWhen>
    </>
  )
}
