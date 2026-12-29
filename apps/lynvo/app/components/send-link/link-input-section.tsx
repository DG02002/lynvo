import { ArrowRight02Icon, AlertCircleIcon } from "@hugeicons/core-free-icons"
import { HugeiconsIcon } from "@hugeicons/react"
import { lazyRouteComponent } from "@tanstack/react-router"
import React from "react"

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
import { LINK_INPUT_ID, takeEarlyLinkInput } from "~/lib/early-link-input"
import { useExternalStore } from "~/lib/external-store"
import { clearPendingShare, takeSharedLink } from "~/lib/shared-link"
import { cn } from "~/lib/utils"

import { ClipboardAccessIcon } from "./clipboard-access-icon"
import { useClipboardUrl } from "./use-clipboard-url"

const ClipboardPermissionDialog = lazyRouteComponent(
  () => import("./clipboard-permission-dialog"),
  "ClipboardPermissionDialog"
)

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
  error: SavedLinkInteractionError | null
  setError: (error: SavedLinkInteractionError | null) => void
  savedUrls: ReadonlySet<string>
}

const useEarlyLinkInput = (
  inputRef: React.RefObject<HTMLInputElement | null>
) => {
  React.useEffect(() => {
    const early = takeEarlyLinkInput()
    if (early?.value) {
      saveInputStore.set(early.value)
    }
    if (early?.isFocused) {
      inputRef.current?.focus()
    }
  }, [inputRef])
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
  error,
  setError,
  savedUrls,
}: LinkInputSectionProps) {
  const url = useExternalStore(saveInputStore)
  const saveButtonRef = React.useRef<HTMLButtonElement>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  useEarlyLinkInput(inputRef)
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

  return (
    <div className="mx-auto flex w-full flex-col gap-4">
      <div
        inert={!clipboardUrl}
        className={cn(
          "relative h-0 transition-opacity duration-200 motion-reduce:transition-none",
          clipboardUrl ? "opacity-100" : "opacity-0"
        )}
      >
        <div className="absolute inset-x-0 -bottom-2">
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

      <label htmlFor={LINK_INPUT_ID} className="sr-only">
        Link
      </label>
      <InputGroup variant="url" className="w-full sm:min-h-16 sm:flex-1">
        <InputGroupInput
          ref={inputRef}
          id={LINK_INPUT_ID}
          placeholder="https://example.com/video"
          variant="url"
          data-url-field-input=""
          value={url}
          onChange={(event) => {
            if (!event.target.value) {
              clearPendingShare()
            }
            saveInputStore.set(event.target.value)
            if (error) {
              setError(null)
            }
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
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
              className="-mr-3 active:scale-[0.96] sm:-mr-2"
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

      <LazyWhen
        part={ClipboardPermissionDialog}
        isNeeded={isClipboardDialogOpen}
      >
        <ClipboardPermissionDialog
          open={isClipboardDialogOpen}
          onOpenChange={setIsClipboardDialogOpen}
          onAllow={requestClipboardAccess}
        />
      </LazyWhen>
    </div>
  )
}
