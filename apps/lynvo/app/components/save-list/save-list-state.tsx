import { AlertCircleIcon, Archive04Icon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import type { IconSvgElement } from "@hugeicons/react"
import { useRef, useEffect, useState } from "react"
import type { ReactNode } from "react"
import type { SavedArtwork } from "~shared/api-contracts"

import { Button } from "~/components/ui/button"
import { Skeleton } from "~/components/ui/skeleton"
import {
  useSpatialNavigation,
  useBackKey,
} from "~/hooks/use-spatial-navigation"
import { cn } from "~/lib/utils"

import { BrowserTitle } from "./browser-title"
import {
  GALLERY_CARD_RADIUS_CLASS,
  FINDER_FOLDER_CONTENT_GRID_CLASS,
  GALLERY_GROUP_CONTENT_CLASS,
  GALLERY_GRID_CLASS,
  SAVE_LIST_BROWSER_LAYOUT_CLASS,
} from "./save-list-layout-constants"
import {
  ImmersiveBrowserHeader,
  SeasonArtworkAside,
  SeasonArtworkFrame,
} from "./save-list-shared-layout"
import { SeasonArtworkPanel } from "./season-artwork-panel"

interface SaveListStateProps {
  readonly title: string
  readonly titleId: string
  readonly description: string
  readonly icon: IconSvgElement
  readonly role?: "alert"
  readonly action?: ReactNode
}

interface SaveListLoadingStateProps {
  readonly label: string
  readonly variant?: "list" | "gallery" | "immersive"
}

const SaveListSkeletonRow = () => (
  <div className="flex items-center gap-2 px-3 py-4 md:gap-3 md:px-4 md:py-5">
    <div className="flex h-12 shrink-0 items-center md:h-14">
      <Skeleton radius="md" className="size-10 md:size-14" />
    </div>
    <div className="flex w-full max-w-md flex-col gap-2">
      <Skeleton className="h-4 w-3/5" />
      <Skeleton className="h-3 w-2/5" />
    </div>
  </div>
)

const SaveListSkeletonTile = () => (
  <div className="w-full">
    <div
      className={cn(
        GALLERY_CARD_RADIUS_CLASS,
        "aspect-2/3 w-full overflow-hidden"
      )}
    >
      <Skeleton radius="none" className="size-full" />
    </div>
    <div className="px-1 pt-3">
      <div className="min-h-12">
        <Skeleton className="mx-auto h-4 w-2/3" />
      </div>
    </div>
  </div>
)

const SaveListState = ({
  title,
  titleId,
  description,
  icon,
  role,
  action,
}: SaveListStateProps) => (
  <section
    aria-labelledby={titleId}
    className="flex min-h-72 w-full flex-col items-center justify-center px-6 py-16 text-center"
    role={role}
  >
    <div
      aria-hidden="true"
      className="mb-5 flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground"
    >
      <HugeiconsIcon icon={icon} strokeWidth={1.8} className="size-7" />
    </div>
    <div className="flex max-w-md flex-col items-center gap-2">
      <h2 id={titleId} className="font-heading text-xl font-semibold">
        {title}
      </h2>
      <p className="max-w-sm text-sm leading-6 text-muted-foreground text-pretty">
        {description}
      </p>
    </div>
    {action}
  </section>
)

export const SaveListLoadingState = ({
  label,
  variant = "list",
}: SaveListLoadingStateProps) => {
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setVisible(true), 200)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div
      aria-label={label}
      className="flex min-h-56 w-full flex-col justify-center"
      role="status"
    >
      <span
        className={
          import.meta.env.SSR || (visible && variant === "immersive")
            ? "text-center text-sm text-muted-foreground"
            : "sr-only"
        }
      >
        {label}
      </span>
      {visible && variant !== "immersive" && (
        <div className="flex flex-col gap-4">
          <div aria-hidden="true" className="h-8" />
          {variant === "gallery" ? (
            <div className={GALLERY_GRID_CLASS} aria-hidden="true">
              {Array.from({ length: 12 }, (_, index) => (
                <SaveListSkeletonTile key={index} />
              ))}
            </div>
          ) : (
            <div
              className="flex flex-col divide-y divide-border/70"
              aria-hidden="true"
            >
              {Array.from({ length: 4 }, (_, index) => (
                <SaveListSkeletonRow key={index} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export const SaveListCardSkeleton = ({ label }: { readonly label: string }) => (
  <Skeleton
    aria-label={label}
    radius="none"
    className="size-full"
    role="status"
  />
)

interface SaveListImmersiveLoadingStateProps {
  readonly title?: string
  readonly savedArtwork?: SavedArtwork
  readonly onNavigateBack: () => void
  readonly kind: "folder" | "gallery-group"
}

const FolderAside = () => (
  <aside
    data-immersive-aside
    className="min-w-0 overflow-hidden border-b px-4 py-3 md:border-r md:border-b-0 md:p-3"
  ></aside>
)

const GalleryGroupAside = () => (
  <SeasonArtworkAside>
    <SeasonArtworkFrame>
      <SaveListCardSkeleton label="Loading artwork…" />
    </SeasonArtworkFrame>
  </SeasonArtworkAside>
)

interface ImmersiveLoadingPreset {
  readonly contentGridClass: string
  readonly contentScrollClass: string
  readonly loadingLabel: string
  readonly Aside: () => ReactNode
}

const immersiveLoadingPresets = {
  folder: {
    contentGridClass: FINDER_FOLDER_CONTENT_GRID_CLASS,
    contentScrollClass: "overflow-x-hidden overflow-y-auto overscroll-y-none",
    loadingLabel: "Loading folder…",
    Aside: FolderAside,
  },
  "gallery-group": {
    contentGridClass: GALLERY_GROUP_CONTENT_CLASS,
    contentScrollClass:
      "md:overflow-x-hidden md:overflow-y-auto md:overscroll-y-none",
    loadingLabel: "Loading gallery group…",
    Aside: GalleryGroupAside,
  },
} satisfies Record<"folder" | "gallery-group", ImmersiveLoadingPreset>

export const SaveListImmersiveLoadingState = ({
  onNavigateBack,
  kind,
  title,
  savedArtwork,
}: SaveListImmersiveLoadingStateProps) => {
  const preset = immersiveLoadingPresets[kind]
  return (
    <section
      data-immersive-browser
      className={cn(
        SAVE_LIST_BROWSER_LAYOUT_CLASS,
        "flex h-svh flex-col overflow-hidden bg-background"
      )}
    >
      <ImmersiveBrowserHeader
        onNavigateBack={onNavigateBack}
        title={title ? <BrowserTitle title={title} /> : null}
        menu={null}
      />
      <div data-immersive-body className={preset.contentGridClass}>
        {savedArtwork?.posterPath || savedArtwork?.stillPath ? (
          <SeasonArtworkAside>
            <SeasonArtworkPanel
              savedArtwork={savedArtwork}
              displayTitle={title ?? ""}
              artworkRequest={undefined}
            />
          </SeasonArtworkAside>
        ) : (
          <preset.Aside />
        )}
        <div
          data-immersive-content
          className={cn(
            "min-h-0 px-4 py-3 md:px-6 md:py-5",
            preset.contentScrollClass
          )}
        >
          <SaveListLoadingState
            variant="immersive"
            label={preset.loadingLabel}
          />
        </div>
      </div>
    </section>
  )
}

interface SaveListFolderFailedStateProps {
  readonly title: string
  readonly onNavigateBack: () => void
  readonly onRetry: () => void
}

export const SaveListFolderFailedState = ({
  title,
  onNavigateBack,
  onRetry,
}: SaveListFolderFailedStateProps) => {
  const containerRef = useRef<HTMLElement>(null)
  useSpatialNavigation({ containerRef, viewKey: "failed", initialKey: "retry" })
  useBackKey(onNavigateBack)
  return (
    <section
      ref={containerRef}
      data-immersive-browser
      className={cn(
        SAVE_LIST_BROWSER_LAYOUT_CLASS,
        "flex h-svh flex-col overflow-hidden bg-background"
      )}
    >
      <ImmersiveBrowserHeader
        onNavigateBack={onNavigateBack}
        title={<BrowserTitle title={title} />}
        menu={null}
      />
      <div data-immersive-body className="flex min-h-0 flex-1 flex-col">
        <div data-immersive-content className="flex min-h-0 flex-1 flex-col">
          <SaveListState
            title="Couldn’t open this folder"
            titleId="save-list-folder-failed-title"
            description="Check your connection, then try again."
            icon={AlertCircleIcon}
            role="alert"
            action={
              <Button
                type="button"
                className="mt-5"
                data-nav-key="retry"
                onClick={onRetry}
              >
                Try again
              </Button>
            }
          />
        </div>
      </div>
    </section>
  )
}

export const SaveListEmptyState = () => (
  <SaveListState
    title="No saved links yet"
    titleId="save-list-empty-title"
    description="Save a movie, show, or folder to see it here."
    icon={Archive04Icon}
  />
)
