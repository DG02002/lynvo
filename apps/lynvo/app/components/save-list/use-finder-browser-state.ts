import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import {
  useBlocker,
  useLocation,
  useNavigate,
  useNavigationType,
  NavigationType,
  type BlockerFunction,
} from "react-router"

import type { LinkItemActions } from "~/features/links/link-item-actions"
import { toLinkViewModel } from "~/features/links/link-view-models"
import {
  getMediaNodeKey,
  getMediaNodeInteractionState,
  getMediaNodeTargetOrUndefined,
} from "~/features/links/media-node-interaction"
import { openPlayableAndMarkOpened } from "~/features/links/open-in-player"
import type { ExtractedLink, LinkViewItem } from "~/features/links/types"
import { savePaths } from "~/lib/paths"

import { createFolderPathSearch, parseFolderPath } from "./folder-path-url"
import {
  getLinksAtFolderPath,
  resolveFolderPath,
  type FolderLevel,
} from "./save-list-browser-model"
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

const areFolderPathsEqual = (
  firstPath: FolderLevel[],
  secondPath: FolderLevel[]
) =>
  firstPath.length === secondPath.length &&
  firstPath.every(
    (folder, index) =>
      folder.id === secondPath[index]?.id &&
      folder.label === secondPath[index]?.label
  )

const isFolderPathResolutionPending = (
  item: LinkViewItem,
  itemRootLinks: ExtractedLink[],
  folderIds: string[]
) =>
  folderIds.length > 0 &&
  itemRootLinks.length === 0 &&
  (item.extractionStatus?.state === "queued" ||
    item.extractionStatus?.state === "running")

// Saved links are often wrappers ("New" > "Show S01" > episodes): descend
// through single-folder levels so the view opens on real content. A node
// qualifies through canExpand (folder with loaded children); mirror-classified
// resolvables with children are still navigable content.
const getSingleFolderDescendPath = (links: ExtractedLink[]): FolderLevel[] => {
  const descendedPath: FolderLevel[] = []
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

// The entry view auto-descends through single-folder wrappers, so leaving it
// must not surface them again one level at a time: when a step up would land
// strictly inside the auto-descended chain, back leaves the saved link.
const isAutoDescendedWrapperLevel = (
  path: readonly FolderLevel[],
  autoDescendPath: readonly FolderLevel[]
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
  const location = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  // Folder navigation can run after awaits (unresolved item expansion), when the
  // creating render's location is stale. Read the latest committed location.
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
  const [rootLinks, setRootLinks] = useState(() => itemRootLinks)
  const autoDescendPath = useMemo(
    () => getSingleFolderDescendPath(rootLinks),
    [rootLinks]
  )
  const initialFolderPath = useMemo(
    () =>
      parsedFolderPath.hasSearchParam
        ? resolveFolderPath(itemRootLinks, parsedFolderPath.ids)
        : getSingleFolderDescendPath(itemRootLinks),
    [itemRootLinks, parsedFolderPath]
  )
  const [folderPath, setFolderPath] = useState<FolderLevel[]>(initialFolderPath)
  const [forwardFolderPaths, setForwardFolderPaths] = useState<FolderLevel[][]>(
    []
  )
  const contentRef = useRef<HTMLDivElement>(null)
  const shouldAutoDescendRef = useRef(
    !parsedFolderPath.hasSearchParam && initialFolderPath.length > 0
  )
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
  const visibleFolderPath = parsedFolderPath.hasSearchParam
    ? urlFolderPath
    : folderPath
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
    nextFolderPath: FolderLevel[],
    replace: boolean
  ) => {
    const currentLocation = locationRef.current
    setFolderPath(nextFolderPath)
    const nextSearch = createFolderPathSearch(
      currentLocation.search,
      nextFolderPath
    )
    if (nextSearch === currentLocation.search) {
      return
    }
    void navigate(
      {
        pathname: currentLocation.pathname,
        search: nextSearch,
        hash: currentLocation.hash,
      },
      // Keeping the state carries the library scroll position and the
      // folder's return target across folder-path navigations.
      {
        preventScrollReset: true,
        replace,
        state: currentLocation.state,
      }
    )
  }

  // Effect-only wrapper: delegates through the effect-event ref. User-event
  // paths call applyFolderNavigation directly.
  const navigateToFolderPath = useEffectEvent(
    (nextFolderPath: FolderLevel[], replace: boolean) =>
      applyFolderNavigation(nextFolderPath, replace)
  )

  // The URL is authoritative for a deep link and for browser POP navigations.
  // The local state only covers the initial auto-descended view before its
  // replace navigation has committed.
  useEffect(() => {
    if (parsedFolderPath.hasSearchParam) {
      if (
        isFolderPathResolutionPending(item, itemRootLinks, parsedFolderPath.ids)
      ) {
        return
      }
      // The router can change the folder independently of local navigation.
      // oxlint-disable-next-line react/set-state-in-effect
      setFolderPath((currentFolderPath) =>
        areFolderPathsEqual(currentFolderPath, urlFolderPath)
          ? currentFolderPath
          : urlFolderPath
      )
      return
    }

    if (shouldAutoDescendRef.current) {
      return
    }

    setFolderPath((currentFolderPath) =>
      currentFolderPath.length === 0 ? currentFolderPath : []
    )
  }, [item, itemRootLinks, parsedFolderPath, urlFolderPath])

  useEffect(() => {
    if (!parsedFolderPath.hasSearchParam && !shouldAutoDescendRef.current) {
      const descendedPath = getSingleFolderDescendPath(itemRootLinks)
      if (descendedPath.length > 0) {
        shouldAutoDescendRef.current = true
        // Keep the incoming Saved link and its initial folder in sync.
        // oxlint-disable-next-line react/set-state-in-effect
        setFolderPath((currentFolderPath) => {
          if (currentFolderPath.length > 0) {
            return currentFolderPath
          }
          return descendedPath
        })
      }
    }
    setRootLinks(itemRootLinks)
    // Deliberately tracks only itemRootLinks: re-running when the URL folder
    // param appears or disappears would reset rootLinks to the initial items
    // and discard links resolved by unresolved item expansion.
    // oxlint-disable-next-line react-hooks/exhaustive-deps, react/exhaustive-effect-dependencies
  }, [itemRootLinks])

  useEffect(() => {
    if (parsedFolderPath.hasSearchParam) {
      if (
        isFolderPathResolutionPending(item, itemRootLinks, parsedFolderPath.ids)
      ) {
        return
      }

      // Canonicalizing a deep link updates local navigation and the router.
      // oxlint-disable-next-line react/set-state-in-effect
      navigateToFolderPath(urlFolderPath, true)
      return
    }

    if (!shouldAutoDescendRef.current || folderPath.length === 0) {
      return
    }
    shouldAutoDescendRef.current = false
    navigateToFolderPath(folderPath, true)
  }, [folderPath, item, itemRootLinks, parsedFolderPath, urlFolderPath])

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
    } catch {
      // A blocked browser cache should not affect navigation.
    }
  }, [item.id])

  const beginFolderNavigation = () => {
    rememberScrollPosition()
    shouldAutoDescendRef.current = false
  }

  const resetFolderNavigation = () => {
    setForwardFolderPaths([])
    beginFolderNavigation()
  }

  const queueForwardFolderPath = (folderPathToQueue: FolderLevel[]) => {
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

  const navigateToFallbackParent = (currentFolderPath: FolderLevel[]) => {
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
      setFolderPath(parentFolderPath)
      void navigate(-1)
      return
    }

    navigateToFallbackParent(visibleFolderPath)
  }

  const shouldBlockFolderExit = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation, historyAction }) =>
      historyAction === NavigationType.Pop &&
      visibleFolderPath.length > 0 &&
      !isAutoDescendedWrapperLevel(
        visibleFolderPath.slice(0, -1),
        autoDescendPath
      ) &&
      currentLocation.pathname.startsWith(savePaths.folderPrefix) &&
      !nextLocation.pathname.startsWith(savePaths.folderPrefix),
    [visibleFolderPath, autoDescendPath]
  )
  const folderExitBlocker = useBlocker(shouldBlockFolderExit)
  const handleBlockedFolderExit = useEffectEvent(() => {
    if (folderExitBlocker.state !== "blocked") {
      return
    }
    folderExitBlocker.reset()
    navigateToFallbackParent(visibleFolderPath)
  })

  useEffect(() => {
    if (folderExitBlocker.state === "blocked") {
      // The router reports a blocked POP after the user initiates it.
      // oxlint-disable-next-line react/set-state-in-effect
      handleBlockedFolderExit()
    }
  }, [folderExitBlocker.state])

  const hasBrowserFolderForward =
    hasBrowserForwardEntry && visibleFolderPath.length > 0

  const navigateToNextFolder = () => {
    if (historyForwardFolderIds) {
      resetFolderNavigation()
      const nextFolderPath = resolveFolderPath(
        rootLinks,
        historyForwardFolderIds
      )
      if (nextFolderPath.length === historyForwardFolderIds.length) {
        setFolderPath(nextFolderPath)
      }
      void navigate(1)
      return
    }

    if (hasBrowserFolderForward) {
      resetFolderNavigation()
      void navigate(1)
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

  const openFolder = async (link: ExtractedLink, targetPath: FolderLevel[]) => {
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

  const handleEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) {
      return
    }
    event.preventDefault()
    navigateToParentFolder()
  })

  useEffect(() => {
    window.addEventListener("keydown", handleEscape)
    return () => window.removeEventListener("keydown", handleEscape)
  }, [])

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
