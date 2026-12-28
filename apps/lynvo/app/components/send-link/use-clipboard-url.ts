import { useEffect, useEffectEvent, useRef } from "react"

import { CLIPBOARD_WRITE_EVENT } from "~/lib/clipboard-events"
import { createExternalStore, useExternalStore } from "~/lib/external-store"
import { isLynvoUrl } from "~/lib/lynvo-url"

type ClipboardPermission = PermissionState | "checking" | "unsupported"

const canSuggest = (value: string) =>
  /^https?:\/\//.test(value) && URL.canParse(value) && !isLynvoUrl(value)

const isClipboardReadable = () =>
  Boolean(navigator.clipboard) && Boolean(navigator.permissions)

const queryClipboardPermission = () =>
  navigator.permissions.query({
    name: "clipboard-read" as PermissionName,
  })

const copiedUrlStore = createExternalStore<string | null>(null)
const permissionStore = createExternalStore<ClipboardPermission>("checking")
const setCopiedUrl = copiedUrlStore.set
const setPermission = permissionStore.set

const useClipboardPermission = (): ClipboardPermission => {
  useEffect(() => {
    if (!isClipboardReadable()) {
      setPermission("unsupported")
      return undefined
    }
    const controller = new AbortController()
    const { signal } = controller
    const follow = async () => {
      try {
        const status = await queryClipboardPermission()
        if (!signal.aborted) {
          setPermission(status.state)
          status.addEventListener("change", () => setPermission(status.state), {
            signal,
          })
        }
      } catch {
        if (!signal.aborted) {
          setPermission("unsupported")
        }
      }
    }
    void follow()
    return () => controller.abort()
  }, [])

  return useExternalStore(permissionStore)
}

const readClipboard = async () => {
  try {
    const copied = await navigator.clipboard.readText()
    setPermission("granted")
    setCopiedUrl(canSuggest(copied) ? copied : null)
  } catch {
    setCopiedUrl(null)
  }
}

export const useClipboardUrl = ({
  currentUrl,
  savedUrls,
  onUse,
}: {
  currentUrl: string
  savedUrls: ReadonlySet<string>
  onUse: (url: string) => void
}) => {
  const copiedUrl = useExternalStore(copiedUrlStore)
  const permission = useClipboardPermission()
  const skipNextGrantedRead = useRef(false)
  const clipboardUrl =
    copiedUrl && copiedUrl !== currentUrl && !savedUrls.has(copiedUrl)
      ? copiedUrl
      : null

  const readWhenGranted = useEffectEvent(() => {
    if (skipNextGrantedRead.current) {
      skipNextGrantedRead.current = false
      return
    }
    void readClipboard()
  })
  const rereadClipboard = useEffectEvent(() => void readClipboard())

  useEffect(() => {
    if (permission !== "granted") {
      return undefined
    }
    const controller = new AbortController()
    const { signal } = controller
    const handleChange = () => rereadClipboard()
    readWhenGranted()
    window.addEventListener("focus", handleChange, { signal })
    window.addEventListener(CLIPBOARD_WRITE_EVENT, handleChange, { signal })
    document.addEventListener("paste", handleChange, { signal })
    return () => controller.abort()
  }, [permission])

  return {
    clipboardUrl,
    clipboardPermission: permission,
    requestClipboardAccess: async () => {
      skipNextGrantedRead.current = true
      await readClipboard()
    },
    applyCopiedUrl: () => {
      if (clipboardUrl) {
        setCopiedUrl(null)
        onUse(clipboardUrl)
      }
    },
  }
}
