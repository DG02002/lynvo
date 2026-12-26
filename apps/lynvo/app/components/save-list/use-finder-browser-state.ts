import { useBlocker, useRouter } from "@tanstack/react-router"
import type { ShouldBlockFn } from "@tanstack/react-router"
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import { toLinkViewModel } from "~/features/links/link-view-models"
import {
  getMediaNodeKey,
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import {
  getNavigationType,
  useAppLocation,
  useAppNavigate,
} from "~/lib/navigation"
import { savePaths } from "~/lib/paths"

import { createFolderPathSearch, parseFolderPath } from "./folder-path-url"
import {
  getLinksAtFolderPath,
  resolveFolderPath,
} from "./save-list-browser-model"
import type { FolderLevel } from "./save-list-browser-model"
import {
  areFolderIdsEqual,
  useFinderFolderHistory,
} from "./use-finder-folder-history"
import { useFinderScrollRestoration } from "./use-finder-scroll-restoration"
import { useFinderWheelNavigation } from "./use-finder-wheel-navigation"

interface UseFinderBrowserStateOptions {
  item: LinkViewItem
  actions: LinkItemActions
  onExit: () => void
}

const getFolderScrollStorageKey = (savedLinkId: string) =>
  `lynvo:save-folder-scroll:${savedLinkId}`

const getLegacyFolderPathStorageKey = (savedLinkId: string) =>
  `lynvo:save-folder-path:${savedLinkId}`

const isFolderPathResolutionPending = (
  item: LinkViewItem,
  itemRootLinks: Array<ExtractedLink>,
  folderIds: Array<string>
) =>
  folderIds.length > 0 &&
  itemRootLinks.length === 0 &&
  (item.extractionStatus?.state === "queued" ||
    item.extractionStatus?.state === "running")
const getSingleFolderDescendPath = (
  links: Array<ExtractedLink>
): Array<FolderLevel> => {
  const descendedPath: Array<FolderLevel> = []
  let currentLinks = links
  while (currentLinks.length === 1) {
    const [onlyLink] = currentLinks
    if (onlyLink === undefined) {
      break
    }
    if (!getMediaNodeInteractionState(onlyLink).canExpand) {
      break
    }
    descendedPath.push({ id: getMediaNodeKey(onlyLink), label: onlyLink.label })
    currentLinks = onlyLink.children ?? []
  }
  return descendedPath
}
const isAutoDescendedWrapperLevel = (
  path: ReadonlyArray<FolderLevel>,
  autoDescendPath: ReadonlyArray<FolderLevel>
) =>
  path.length < autoDescendPath.length &&
  path.every((folder, index) => folder.id === autoDescendPath[index]?.id)

export const useFinderBrowserState = ({
  item,
  actions,
  onExit,
}: UseFinderBrowserStateOptions) => {
  const itemRootLinks = useMemo(
    () => toLinkViewModel(item).extractedLinks,
    [item]
  )
  const router = useRouter()
  const location = useAppLocation()
  const navigate = useAppNavigate()
  const navigationType = getNavigationType()
  const locationRef = useRef(location)
  const itemRef = useRef(item)
  useLayoutEffect(() => {
    locationRef.current = location
  }, [location])
  useLayoutEffect(() => {
    itemRef.current = item
  }, [item])
  const isMountedRef = useRef(true)
  const folderOpenRequestRef = useRef(0)
  const parsedFolderPath = useMemo(
    () => parseFolderPath(location.search),
    [location.search]
  )
  const [tree, setTree] = useState({
    source: itemRootLinks,
    links: itemRootLinks,
    initialKey: location.key,
  })
  if (tree.source !== itemRootLinks) {
    setTree({
      source: itemRootLinks,
      links: itemRootLinks,
      initialKey: location.key,
    })
  }
  const rootLinks = tree.links
  const setRootLinks = (links: Array<ExtractedLink>) =>
    setTree((current) => ({ ...current, links }))
  const autoDescendPath = useMemo(
    () => getSingleFolderDescendPath(rootLinks),
    [rootLinks]
  )
  const [forwardFolderPaths, setForwardFolderPaths] = useState<
    Array<Array<FolderLevel>>
  >([])
  const contentRef = useRef<HTMLDivElement>(null)
  const {
    previousFolderIds,
    forwardFolderIds: historyForwardFolderIds,
    hasBrowserForwardEntry,
  } = useFinderFolderHistory({
    locationKey: location.key,
    navigationType,
    folderIds: parsedFolderPath.ids,
  })

  const urlFolderPath = useMemo(
    () => resolveFolderPath(rootLinks, parsedFolderPath.ids),
    [parsedFolderPath.ids, rootLinks]
  )
  const visibleFolderPath =
    !parsedFolderPath.hasSearchParam && tree.initialKey === location.key
      ? autoDescendPath
      : urlFolderPath
  const currentLinks = useMemo(
    () => getLinksAtFolderPath(rootLinks, visibleFolderPath),
    [rootLinks, visibleFolderPath]
  )
  const currentFolderKey = visibleFolderPath.at(-1)?.id ?? item.url

  const { rememberScrollPosition } = useFinderScrollRestoration({
    contentRef,
    currentFolderKey,
    storageKey: item.id ? getFolderScrollStorageKey(item.id) : undefined,
  })

  const applyFolderNavigation = (
    nextFolderPath: Array<FolderLevel>,
    replace: boolean
  ) => {
    const currentLocation = locationRef.current
    const state: unknown = currentLocation.state
    const nextSearch = createFolderPathSearch(
      currentLocation.search,
      nextFolderPath
    )
    if (nextSearch === currentLocation.search) {
      return
    }
    void navigate(
      `${currentLocation.pathname}${nextSearch}${currentLocation.hash}`,
      {
        preventScrollReset: true,
        replace,
        state: state && typeof state === "object" ? state : undefined,
      }
    )
  }
  const navigateToFolderPath = useEffectEvent(
    (nextFolderPath: Array<FolderLevel>, replace: boolean) =>
      applyFolderNavigation(nextFolderPath, replace)
  )

  useEffect(() => {
    if (
      isFolderPathResolutionPending(item, itemRootLinks, parsedFolderPath.ids)
    ) {
      return
    }
    if (parsedFolderPath.hasSearchParam || visibleFolderPath.length > 0) {
      navigateToFolderPath(visibleFolderPath, true)
    }
  }, [item, itemRootLinks, parsedFolderPath, visibleFolderPath])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!item.id || globalThis.window === undefined) {
      return
    }
    try {
      window.sessionStorage.removeItem(getLegacyFolderPathStorageKey(item.id))
    } catch (error) {
      console.warn("Unable to remove the old folder path", error)
    }
  }, [item.id])

  const beginFolderNavigation = () => {
    rememberScrollPosition()
  }

  const resetFolderNavigation = () => {
    setForwardFolderPaths([])
    beginFolderNavigation()
  }

  const queueForwardFolderPath = (folderPathToQueue: Array<FolderLevel>) => {
    setForwardFolderPaths((currentForwardFolderPaths) => [
      folderPathToQueue,
      ...currentForwardFolderPaths,
    ])
  }

  const consumeForwardFolderPath = () => {
    beginFolderNavigation()
    setForwardFolderPaths((currentForwardFolderPaths) =>
      currentForwardFolderPaths.slice(1)
    )
  }

  const navigateToFallbackParent = (currentFolderPath: Array<FolderLevel>) => {
    beginFolderNavigation()
    queueForwardFolderPath(currentFolderPath)
    applyFolderNavigation(currentFolderPath.slice(0, -1), true)
  }

  const navigateToParentFolder = () => {
    const parentFolderPath = visibleFolderPath.slice(0, -1)
    if (
      visibleFolderPath.length === 0 ||
      isAutoDescendedWrapperLevel(parentFolderPath, autoDescendPath)
    ) {
      onExit()
      return
    }

    const parentFolderIds = parentFolderPath.map((folder) => folder.id)
    if (
      previousFolderIds &&
      areFolderIdsEqual(previousFolderIds, parentFolderIds)
    ) {
      beginFolderNavigation()
      router.history.back()
      return
    }

    navigateToFallbackParent(visibleFolderPath)
  }

  const shouldBlockFolderExit = useCallback<ShouldBlockFn>(
    ({ current, next, action }) =>
      (action === "BACK" || action === "GO") &&
      visibleFolderPath.length > 0 &&
      !isAutoDescendedWrapperLevel(
        visibleFolderPath.slice(0, -1),
        autoDescendPath
      ) &&
      current.pathname.startsWith(savePaths.folderPrefix) &&
      !next.pathname.startsWith(savePaths.folderPrefix),
    [visibleFolderPath, autoDescendPath]
  )
  const folderExitBlocker = useBlocker({
    shouldBlockFn: shouldBlockFolderExit,
    enableBeforeUnload: false,
    withResolver: true,
  })
  const handleBlockedFolderExit = useEffectEvent(() => {
    if (folderExitBlocker.status !== "blocked") {
      return
    }
    folderExitBlocker.reset()
    navigateToFallbackParent(visibleFolderPath)
  })

  useEffect(() => {
    if (folderExitBlocker.status === "blocked") {
      let active = true
      queueMicrotask(() => {
        if (active) {
          handleBlockedFolderExit()
        }
      })
      return () => {
        active = false
      }
    }
    return undefined
  }, [folderExitBlocker.status])

  const hasBrowserFolderForward =
    hasBrowserForwardEntry && visibleFolderPath.length > 0

  const navigateToNextFolder = () => {
    if (historyForwardFolderIds) {
      resetFolderNavigation()
      router.history.forward()
      return
    }

    if (hasBrowserFolderForward) {
      resetFolderNavigation()
      router.history.forward()
      return
    }

    const [nextFolderPath] = forwardFolderPaths
    if (!nextFolderPath) {
      return
    }
    consumeForwardFolderPath()
    applyFolderNavigation(nextFolderPath, false)
  }

  const { resetHorizontalGesture } = useFinderWheelNavigation({
    contentRef,
    hasForwardFolderPaths:
      forwardFolderPaths.length > 0 ||
      historyForwardFolderIds !== undefined ||
      hasBrowserFolderForward,
    navigateToParentFolder,
    navigateToNextFolder,
  })

  const openFolder = async (
    link: ExtractedLink,
    targetPath: Array<FolderLevel>
  ) => {
    const folderOpenRequest = ++folderOpenRequestRef.current
    const openedFromLocationKey = locationRef.current.key
    resetHorizontalGesture()
    const linkKey = getMediaNodeKey(link)
    const linkTarget = getMediaNodeTargetOrUndefined(link)
    if (linkTarget !== undefined) {
      actions.markOpened(item.url, linkTarget)
    }
    if (
      getMediaNodeInteractionState(link).needsResolution &&
      linkTarget !== undefined
    ) {
      const resolvedLinks = await actions.expandFolder(
        item.url,
        linkKey,
        linkTarget
      )
      if (
        !resolvedLinks ||
        !isMountedRef.current ||
        folderOpenRequest !== folderOpenRequestRef.current ||
        openedFromLocationKey !== locationRef.current.key
      ) {
        return
      }
      setRootLinks(resolvedLinks)
    }
    resetFolderNavigation()
    applyFolderNavigation(targetPath, false)
  }

  const refreshFolder = async (linkKey: string, folderUrl: string) => {
    const folderRefreshRequest = ++folderOpenRequestRef.current
    const refreshedFromLocationKey = locationRef.current.key
    const refreshedForItemId = item.id ?? item.url
    const resolvedLinks = await actions.expandFolder(
      item.url,
      linkKey,
      folderUrl
    )
    if (
      resolvedLinks &&
      isMountedRef.current &&
      folderRefreshRequest === folderOpenRequestRef.current &&
      refreshedFromLocationKey === locationRef.current.key &&
      refreshedForItemId === (itemRef.current.id ?? itemRef.current.url)
    ) {
      setRootLinks(resolvedLinks)
    }
  }

  const openLink = async (link: ExtractedLink) => {
    const linkKey = getMediaNodeKey(link)
    if (getMediaNodeInteractionState(link).isFolder) {
      await openFolder(link, [
        ...visibleFolderPath,
        { id: linkKey, label: link.label },
      ])
      return
    }

    await openPlayableAndMarkOpened({
      actions,
      itemUrl: item.url,
      playableLink: link,
      open: () => actions.play(link),
      shouldPropagateError: true,
    })
  }

  return {
    rootLinks,
    folderPath: visibleFolderPath,
    currentLinks,
    contentRef,
    openFolder,
    openLink,
    refreshFolder,
    navigateToParentFolder,
    selectRoot: () => {
      resetHorizontalGesture()
      resetFolderNavigation()
      applyFolderNavigation([], true)
    },
  }
}
