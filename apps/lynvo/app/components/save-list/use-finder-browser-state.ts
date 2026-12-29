import { useRouter } from "@tanstack/react-router"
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
import { useBackDismiss } from "~/hooks/use-back-dismiss"
import {
  getNavigationType,
  useAppLocation,
  useAppNavigate,
} from "~/lib/navigation"
import { savePaths } from "~/lib/paths"

import {
  createFolderPathSearch,
  getFolderCodes,
  parseFolderPath,
} from "./folder-path-url"
import {
  getFolderTabLevels,
  hasFolderChoice,
  isTabLevel,
  openFirstTabs,
} from "./folder-tab-levels"
import { setFolderTabs, useFolderTabs } from "./folder-tabs-preference"
import {
  getLinksAtFolderPath,
  getSingleFolderDescendPath,
  resolveFolderPath,
} from "./save-list-browser-model"
import type { FolderLevel } from "./save-list-browser-model"
import {
  areFolderCodesEqual,
  useFinderFolderHistory,
} from "./use-finder-folder-history"
import { useFinderScrollRestoration } from "./use-finder-scroll-restoration"

interface UseFinderBrowserStateOptions {
  item: LinkViewItem
  actions: LinkItemActions
  onExit: () => void
}

const getFolderScrollStorageKey = (savedLinkId: string) =>
  `lynvo:save-folder-scroll:${savedLinkId}`

const isFolderPathResolutionPending = (
  item: LinkViewItem,
  itemRootLinks: Array<ExtractedLink>,
  folderCodes: Array<string>
) =>
  folderCodes.length > 0 &&
  itemRootLinks.length === 0 &&
  (item.extractionStatus?.state === "queued" ||
    item.extractionStatus?.state === "running")
const isAutoDescendedWrapperLevel = (
  path: ReadonlyArray<FolderLevel>,
  autoDescendPath: ReadonlyArray<FolderLevel>
) =>
  path.length < autoDescendPath.length &&
  path.every((folder, index) => folder.id === autoDescendPath[index]?.id)

interface BackPathOptions {
  readonly rootLinks: Array<ExtractedLink>
  readonly folderPath: Array<FolderLevel>
  readonly autoDescendPath: ReadonlyArray<FolderLevel>
  readonly isShowingTabs: boolean
}

const getBackPath = ({
  rootLinks,
  folderPath,
  autoDescendPath,
  isShowingTabs,
}: BackPathOptions): Array<FolderLevel> | undefined => {
  for (let depth = folderPath.length - 1; depth >= 0; depth--) {
    const parentPath = folderPath.slice(0, depth)
    if (isAutoDescendedWrapperLevel(parentPath, autoDescendPath)) {
      return undefined
    }
    if (!isShowingTabs || !isTabLevel(rootLinks, parentPath)) {
      return parentPath
    }
  }
  return undefined
}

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
  const contentRef = useRef<HTMLDivElement>(null)
  const { previousFolderCodes } = useFinderFolderHistory({
    locationKey: location.key,
    navigationType,
    folderCodes: parsedFolderPath.codes,
  })

  const urlFolderPath = useMemo(
    () => resolveFolderPath(rootLinks, parsedFolderPath.codes),
    [parsedFolderPath.codes, rootLinks]
  )
  const isShowingTabs = useFolderTabs()
  const baseFolderPath =
    !parsedFolderPath.hasSearchParam && tree.initialKey === location.key
      ? autoDescendPath
      : urlFolderPath
  const visibleFolderPath = useMemo(
    () =>
      isShowingTabs ? openFirstTabs(rootLinks, baseFolderPath) : baseFolderPath,
    [baseFolderPath, isShowingTabs, rootLinks]
  )
  const tabLevels = useMemo(
    () =>
      isShowingTabs ? getFolderTabLevels(rootLinks, visibleFolderPath) : [],
    [isShowingTabs, rootLinks, visibleFolderPath]
  )
  const backPath = useMemo(
    () =>
      getBackPath({
        rootLinks,
        folderPath: visibleFolderPath,
        autoDescendPath,
        isShowingTabs,
      }),
    [autoDescendPath, isShowingTabs, rootLinks, visibleFolderPath]
  )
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
        state:
          typeof currentLocation.state === "object" && currentLocation.state
            ? { ...currentLocation.state }
            : undefined,
      }
    )
  }
  const navigateToFolderPath = useEffectEvent(
    (nextFolderPath: Array<FolderLevel>, replace: boolean) =>
      applyFolderNavigation(nextFolderPath, replace)
  )

  useEffect(() => {
    if (
      isFolderPathResolutionPending(item, itemRootLinks, parsedFolderPath.codes)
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

  const navigateToFallbackParent = (parentFolderPath: Array<FolderLevel>) => {
    rememberScrollPosition()
    applyFolderNavigation(parentFolderPath, true)
  }

  const navigateToParentFolder = () => {
    if (!backPath) {
      onExit()
      return
    }

    if (
      previousFolderCodes &&
      areFolderCodesEqual(previousFolderCodes, getFolderCodes(backPath))
    ) {
      rememberScrollPosition()
      router.history.back()
      return
    }

    navigateToFallbackParent(backPath)
  }

  const shouldBlockFolderExit = useCallback<ShouldBlockFn>(
    ({ current, next, action }) =>
      (action === "BACK" || action === "GO") &&
      backPath !== undefined &&
      current.pathname.startsWith(savePaths.folderPrefix) &&
      !next.pathname.startsWith(savePaths.folderPrefix),
    [backPath]
  )
  useBackDismiss(
    true,
    () => navigateToFallbackParent(backPath ?? []),
    shouldBlockFolderExit
  )
  const openFolder = async (
    link: ExtractedLink,
    targetPath: Array<FolderLevel>
  ) => {
    const folderOpenRequest = ++folderOpenRequestRef.current
    const openedFromLocationKey = locationRef.current.key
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
    rememberScrollPosition()
    applyFolderNavigation(
      targetPath,
      isShowingTabs && isTabLevel(rootLinks, targetPath.slice(0, -1))
    )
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

  const toggleFolderTabs = () => {
    setFolderTabs(!isShowingTabs)
    const [firstLevel] = tabLevels
    if (firstLevel) {
      rememberScrollPosition()
      applyFolderNavigation(firstLevel.parentPath, true)
    }
  }

  return {
    tabLevels,
    hasTabs: tabLevels.length > 0,
    folderTabs: hasFolderChoice(rootLinks, visibleFolderPath)
      ? { isShown: isShowingTabs, onToggle: toggleFolderTabs }
      : undefined,
    rootLinks,
    folderPath: visibleFolderPath,
    currentLinks,
    contentRef,
    openFolder,
    openLink,
    refreshFolder,
    navigateToParentFolder,
    selectRoot: () => {
      rememberScrollPosition()
      applyFolderNavigation([], true)
    },
  }
}
