import { useEffect, useEffectEvent, useRef, useState } from "react"

import { CLIPBOARD_WRITE_EVENT } from "~/lib/clipboard-events"

type ClipboardPermission = PermissionState | "checking" | "unsupported"

const isHttpUrl = (value: string) => /^https?:\/\//.test(value)

const isClipboardReadable = () =>
  Boolean(navigator.clipboard) && Boolean(navigator.permissions)

const queryClipboardPermission = () =>
  navigator.permissions.query({
    // SAFETY: Chromium implements clipboard-read, but the shared DOM PermissionName union omits it.
    name: "clipboard-read" as PermissionName,
  })

const useClipboardPermission = () => {
  const [permission, setPermission] = useState<ClipboardPermission>(() =>
    isClipboardReadable() ? "checking" : "unsupported"
  )

  useEffect(() => {
    if (!isClipboardReadable()) {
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

  return [permission, setPermission] as const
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
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null)
  const [permission, setPermission] = useClipboardPermission()
  const skipNextGrantedRead = useRef(false)
  const clipboardUrl =
    copiedUrl && copiedUrl !== currentUrl && !savedUrls.has(copiedUrl)
      ? copiedUrl
      : null

  const readClipboard = async () => {
    try {
      const copied = await navigator.clipboard.readText()
      setPermission("granted")
      setCopiedUrl(isHttpUrl(copied) ? copied : null)
    } catch {
      setCopiedUrl(null)
    }
  }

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
