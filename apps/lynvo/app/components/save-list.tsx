import { lazy, Suspense, useEffect, useMemo } from "react"

import { LazyWhen } from "~/components/lazy-when"
import {
  SaveListImmersiveLoadingState,
  SaveListLoadingState,
} from "~/components/save-list/save-list-state"
import { useGalleryGroupRoute } from "~/components/save-list/use-gallery-group-route"
import { useSaveFolderRoute } from "~/components/save-list/use-save-folder-route"
import {
  getSaveListScrollPosition,
  useSaveListFullscreen,
} from "~/components/save-list/use-save-list-fullscreen"
import { LinkInputSection } from "~/components/send-link/link-input-section"
import {
  highlightLink,
  useLinkActions,
} from "~/features/links/use-link-actions"
import { useLinks } from "~/features/links/use-links"
import { getMediaView } from "~/features/site/settings/media-view-preference"
import { PAGE_GUTTER_CLASS } from "~/lib/constants"
import { useAppLocation } from "~/lib/navigation"
import { takeSavedLinkId } from "~/lib/shared-link"
import { useIsTvBroAndroidTv } from "~/lib/use-client-profile"
import { cn } from "~/lib/utils"

import { SaveListSessionProvider } from "./save-list/save-list-session"

const AddPluginDomainAlertDialog = lazy(() =>
  import("~/components/links/add-plugin-domain-alert-dialog").then(
    (module) => ({ default: module.AddPluginDomainAlertDialog })
  )
)
const loadGalleryLibrary = () =>
  import("~/components/save-list/gallery-library")
const loadSaveListBrowser = () =>
  import("~/components/save-list/save-list-browser")
const preloadLibraryView = () =>
  getMediaView() === "gallery" ? loadGalleryLibrary() : loadSaveListBrowser()

if (!import.meta.env.SSR) {
  void preloadLibraryView().catch(() => undefined)
}

const GalleryLibrary = lazy(loadGalleryLibrary)
const SaveListBrowser = lazy(() =>
  loadSaveListBrowser().then((module) => ({ default: module.SaveListBrowser }))
)
const LinkSelectionDialog = lazy(() =>
  import("~/components/send-link/link-selection-dialog").then((module) => ({
    default: module.LinkSelectionDialog,
  }))
)

const useHighlightedSavedLink = () => {
  useEffect(() => {
    const savedLinkId = takeSavedLinkId()
    if (savedLinkId) {
      highlightLink(savedLinkId)
    }
  }, [])
}

export const SaveList = () => {
  const location = useAppLocation()
  const isTvBroSaveInputHidden = useIsTvBroAndroidTv()
  const { links, isLoading } = useLinks()
  const { selectedItemUrl, isFolderRoute, openSavedFolder, closeSavedFolder } =
    useSaveFolderRoute(links, isLoading)
  const {
    input,
    extractingItems,
    highlightedId,
    linkItemActions,
    selectionDialog,
    pluginDomainDialog,
  } = useLinkActions(links)
  useHighlightedSavedLink()
  const {
    isGalleryMediaView,
    openGroupKey,
    exitGroup,
    openGroup,
    clearGroupParam,
  } = useGalleryGroupRoute()
  const isGroupRoute = openGroupKey !== null
  const isImmersiveRoute = isFolderRoute || isGroupRoute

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
  if (isImmersiveRoute && isLoading) {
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
            onSave={(url) => void input.handleSave(url)}
            isSaving={input.isSaving}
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
        isLoading={isLoading}
        shouldShowRowPosters={isGalleryMediaView}
      >
        <div className="w-full">
          <Suspense
            fallback={
              <SaveListLoadingState
                label="Loading saved links…"
                variant={isGalleryMediaView ? "gallery" : "list"}
              />
            }
          >
            {isGalleryMediaView && !isFolderRoute ? (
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
                selectedItemUrl={selectedItemUrl}
                onSelectedItemUrlChange={(itemUrl) =>
                  itemUrl
                    ? openSavedFolderFromLibrary(itemUrl)
                    : closeSavedFolder()
                }
              />
            )}
          </Suspense>
        </div>
      </SaveListSessionProvider>

      <LazyWhen isNeeded={selectionDialog.state.open}>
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
      <LazyWhen isNeeded={pluginDomainDialog.suggestion !== null}>
        <AddPluginDomainAlertDialog
          suggestion={pluginDomainDialog.suggestion}
          isAdding={pluginDomainDialog.isAdding}
          onAdd={(credentials) => void pluginDomainDialog.add(credentials)}
          onDismiss={pluginDomainDialog.dismiss}
        />
      </LazyWhen>
    </div>
  )
}
