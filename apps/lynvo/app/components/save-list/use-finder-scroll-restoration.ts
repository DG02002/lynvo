import { numeric, record } from "@dg02002/lynvo-plugin-server-protocol/decoder"
import { useLayoutEffect, useRef } from "react"
import type { RefObject } from "react"

import { getIsTvBroAndroidTv } from "~/lib/client-profile"

const scrollPositionsSchema = record(numeric)

interface UseFinderScrollRestorationOptions {
  contentRef: RefObject<HTMLDivElement | null>
  currentFolderKey: string
  storageKey?: string
}

export const useFinderScrollRestoration = ({
  contentRef,
  currentFolderKey,
  storageKey,
}: UseFinderScrollRestorationOptions) => {
  const scrollPositionsRef = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    if (!storageKey || globalThis.window === undefined) {
      return
    }
    try {
      const storedPositions = scrollPositionsSchema.decode(
        JSON.parse(window.sessionStorage.getItem(storageKey) ?? "{}")
      )
      if (!storedPositions.ok) {
        return
      }
      for (const [folderKey, position] of Object.entries(
        storedPositions.success
      )) {
        scrollPositionsRef.current.set(folderKey, position)
      }
    } catch {
      return
    }
  }, [storageKey])

  useLayoutEffect(() => {
    const target = getIsTvBroAndroidTv() ? window : contentRef.current
    target?.scrollTo({
      top: scrollPositionsRef.current.get(currentFolderKey) ?? 0,
    })
  }, [contentRef, currentFolderKey])

  const rememberScrollPosition = () => {
    const position = getIsTvBroAndroidTv()
      ? window.scrollY
      : (contentRef.current?.scrollTop ?? 0)
    scrollPositionsRef.current.set(currentFolderKey, position)
    if (!storageKey || globalThis.window === undefined) {
      return
    }
    try {
      window.sessionStorage.setItem(
        storageKey,
        JSON.stringify(Object.fromEntries(scrollPositionsRef.current))
      )
    } catch {
      return
    }
  }

  return { rememberScrollPosition }
}
