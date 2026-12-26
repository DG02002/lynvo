import { ArrowRight02Icon, AlertCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import React, { lazy, Suspense } from "react"

import { LazyWhen } from "~/components/lazy-when"
import { Spinner } from "~/components/spinner"
import { Alert, AlertDescription, AlertTitle } from "~/components/ui/alert"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "~/components/ui/input-group"
import { linkCopy } from "~/features/links/link-copy"
import type { SavedLinkInteractionError } from "~/features/links/saved-link-interaction"
import { saveInputStore } from "~/features/links/use-link-actions"
import type { ExtractionPreview } from "~/features/links/use-link-actions"
import { useExternalStore } from "~/lib/external-store"
import { takeSharedLink } from "~/lib/shared-link"
import { cn } from "~/lib/utils"

import { ClipboardAccessIcon } from "./clipboard-access-icon"
import { useClipboardUrl } from "./use-clipboard-url"

const ExtractionSourceFlow = lazy(() =>
  import("./extraction-source-flow").then((module) => ({
    default: module.ExtractionSourceFlow,
  }))
)
const ClipboardPermissionDialog = lazy(() =>
  import("./clipboard-permission-dialog").then((module) => ({
    default: module.ClipboardPermissionDialog,
  }))
)

const sourceStatusMessage = (status: string | undefined) => {
  if (status === "maintenance") {
    return "This Source is undergoing maintenance. Some links may be unavailable."
  }
  if (status === "degraded") {
    return "This Source is responding slowly. Some links may be unavailable."
  }
  if (status === "down") {
    return "This Source is temporarily unavailable. Try again later."
  }
  return undefined
}

const sourceStatusLabel = (status: string) => {
  if (status === "maintenance") {
    return "Maintenance"
  }
  if (status === "degraded") {
    return "Degraded"
  }
  if (status === "down") {
    return "Unavailable"
  }
  return "Status unavailable"
}

const errorTitles = {
  duplicate: linkCopy.errors.duplicate,
  generic: linkCopy.errors.generic,
  unsupported: linkCopy.errors.unsupported,
} satisfies Record<SavedLinkInteractionError["kind"], string>

const getErrorTitle = (error: SavedLinkInteractionError) =>
  errorTitles[error.kind]

interface LinkInputSectionProps {
  onSave: (url?: string) => void
  isSaving: boolean
  extractionPreview: ExtractionPreview | null
  error: SavedLinkInteractionError | null
  setError: (error: SavedLinkInteractionError | null) => void
  savedUrls: ReadonlySet<string>
}

const usePrefilledSharedLink = (
  saveButtonRef: React.RefObject<HTMLButtonElement | null>
) => {
  React.useEffect(() => {
    const prefill = () => {
      const sharedUrl = takeSharedLink()
      if (sharedUrl) {
        saveInputStore.set(sharedUrl)
        window.requestAnimationFrame(() => saveButtonRef.current?.focus())
      }
    }
    prefill()
    window.addEventListener("hashchange", prefill)
    return () => window.removeEventListener("hashchange", prefill)
  }, [saveButtonRef])
}

export function LinkInputSection({
  onSave,
  isSaving,
  extractionPreview,
  error,
  setError,
  savedUrls,
}: LinkInputSectionProps) {
  const url = useExternalStore(saveInputStore)
  const saveButtonRef = React.useRef<HTMLButtonElement>(null)
  usePrefilledSharedLink(saveButtonRef)
  const linkInputErrorId = React.useId()
  const [isClipboardDialogOpen, setIsClipboardDialogOpen] =
    React.useState(false)
  const {
    clipboardUrl,
    clipboardPermission,
    requestClipboardAccess,
    applyCopiedUrl,
  } = useClipboardUrl({
    currentUrl: url,
    savedUrls,
    onUse: (copiedUrl) => {
      saveInputStore.set(copiedUrl)
      setError(null)
      onSave(copiedUrl)
    },
  })
  const statusMessage = sourceStatusMessage(
    extractionPreview?.meta.sourceStatus
  )

  return (
    <div className="w-full mx-auto mb-8 flex flex-col gap-4">
      <div
        inert={!clipboardUrl}
        className={cn(
          "grid transition-collapse duration-200 motion-reduce:transition-none",
          clipboardUrl
            ? "grid-rows-[1fr] opacity-100"
            : "grid-rows-[0fr] opacity-0"
        )}
      >
        <div className="min-h-0 overflow-hidden">
          <button
            type="button"
            className="w-full cursor-pointer rounded-md px-1 py-2 text-left"
            onClick={applyCopiedUrl}
            tabIndex={clipboardUrl ? 0 : -1}
          >
            <span className="shimmer shimmer-color-blue-500/60 shimmer-duration-5000 shimmer-spread-24 motion-reduce:animate-none block max-w-full truncate text-base font-normal text-primary">
              {clipboardUrl}
            </span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-4 translate-y-0 opacity-100 transition-opacity-transform duration-200 starting:-translate-y-2 starting:opacity-0">
          <Alert
            id={linkInputErrorId}
            variant={error.kind === "duplicate" ? "warning" : "destructive"}
          >
            <HugeiconsIcon icon={AlertCircleIcon} />
            <AlertTitle>{getErrorTitle(error)}</AlertTitle>
            {error.kind !== "duplicate" && (
              <AlertDescription>{error.message}</AlertDescription>
            )}
          </Alert>
        </div>
      )}

      <label htmlFor="link-input" className="sr-only">
        Link
      </label>
      <InputGroup variant="url" className="w-full sm:flex-1">
        <InputGroupInput
          id="link-input"
          placeholder="https://example.com/video"
          variant="url"
          data-url-field-input=""
          value={url}
          onChange={(e) => {
            saveInputStore.set(e.target.value)
            if (error) {
              setError(null)
            }
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              onSave()
            }
          }}
          aria-invalid={Boolean(error && error.kind !== "duplicate")}
          aria-describedby={error ? linkInputErrorId : undefined}
        />
        <InputGroupAddon align="inline-end">
          {(clipboardPermission === "prompt" ||
            clipboardPermission === "denied") && (
            <InputGroupButton
              type="button"
              onClick={() => setIsClipboardDialogOpen(true)}
              size="icon-lg"
              variant="quiet"
              title="Enable clipboard suggestions"
              aria-label="Enable clipboard suggestions"
              className="active:scale-[0.96]"
            >
              <ClipboardAccessIcon className="size-8" />
            </InputGroupButton>
          )}
          <InputGroupButton
            ref={saveButtonRef}
            type="button"
            onClick={() => onSave()}
            disabled={isSaving || !url.trim()}
            size="icon-lg"
            title="Save link"
            aria-label="Save link"
            variant="default"
            className="size-12 -my-[5px] sm:size-13"
            data-url-field-save-button=""
          >
            {isSaving ? (
              <Spinner className="size-7" aria-label="Saving link…" />
            ) : (
              <HugeiconsIcon
                icon={ArrowRight02Icon}
                strokeWidth={2}
                className="size-8"
              />
            )}
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>

      <LazyWhen isNeeded={isClipboardDialogOpen}>
        <ClipboardPermissionDialog
          open={isClipboardDialogOpen}
          onOpenChange={setIsClipboardDialogOpen}
          onAllow={requestClipboardAccess}
        />
      </LazyWhen>

      {isSaving && extractionPreview && (
        <div className="flex flex-col gap-1 px-3 text-xs text-muted-foreground">
          <Suspense>
            <ExtractionSourceFlow
              meta={extractionPreview.meta}
              statusLabel={
                extractionPreview.meta.sourceStatus &&
                extractionPreview.meta.sourceStatus !== "active"
                  ? sourceStatusLabel(extractionPreview.meta.sourceStatus)
                  : undefined
              }
            />
          </Suspense>
          {statusMessage && (
            <span className="text-xs text-muted-foreground">
              {statusMessage}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
