import { sleep } from "@dg02002/lynvo-plugin-server-protocol"
import { useEffect, useSyncExternalStore } from "react"

import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "./browser-storage"
import { createExternalStore } from "./external-store"
import { getSessionUser } from "./session-store"

const FRESH_MS = 30_000
const RELOAD_RETRY_DELAYS_MS = [300, 1500]

interface ResourceState<Value> {
  readonly data: Value | undefined
  readonly error: unknown
  readonly isLoading: boolean
}

export interface Resource<Value> {
  readonly getState: () => ResourceState<Value>
  readonly subscribe: (listener: () => void) => () => void
  readonly refresh: () => Promise<void>
  readonly reload: () => Promise<void>
  readonly retry: () => Promise<void>
}

const savedResources = new Map<string, () => void>()

const UNLOADED = { data: undefined, error: undefined, isLoading: true }

const getOwner = (): string =>
  `${getSessionUser()?.sessionId} ${__BUILD_TIME__}`

interface SavedData<Value> {
  readonly owner: string
  readonly data: Value
}

const readSaved = <Value>(key: string): SavedData<Value> | undefined => {
  const raw = readStorageItem(key, "sessionStorage")
  if (raw === null) {
    return undefined
  }
  try {
    const saved = JSON.parse(raw) as SavedData<Value>
    return saved.owner === getOwner() ? saved : undefined
  } catch {
    return undefined
  }
}

export const createResource = <Value>(
  load: () => Promise<Value>,
  name?: string,
  wait: (ms: number) => Promise<void> = sleep
): Resource<Value> => {
  const storageKey = name && `lynvo-data:${name}`
  const saved = storageKey ? readSaved<Value>(storageKey)?.data : undefined
  const store = createExternalStore<ResourceState<Value>>(
    saved === undefined ? UNLOADED : { ...UNLOADED, data: saved }
  )
  let loadedAt = 0
  let latestLoad = 0
  let shownLoad = 0
  let listenerCount = 0
  let pending: Promise<void> | undefined

  const receive = (data: Value, thisLoad: number): void => {
    const current = store.getSnapshot().data
    const content = JSON.stringify(data)
    const isSame = current !== undefined && JSON.stringify(current) === content
    const isLatest = thisLoad === latestLoad
    shownLoad = thisLoad
    if (isLatest) {
      loadedAt = Date.now()
      pending = undefined
    }
    store.set({
      data: isSame ? current : data,
      error: undefined,
      isLoading: !isLatest,
    })
    if (storageKey && !isSame) {
      writeStorageItem(
        storageKey,
        `{"owner":${JSON.stringify(getOwner())},"data":${content}}`,
        "sessionStorage"
      )
    }
  }

  const runLoad = async (
    thisLoad: number,
    retryDelaysMs: ReadonlyArray<number>
  ): Promise<void> => {
    try {
      const data = await load()
      if (thisLoad > shownLoad) {
        receive(data, thisLoad)
      }
    } catch (error) {
      const [delayMs, ...laterDelaysMs] = retryDelaysMs
      if (thisLoad === latestLoad && delayMs !== undefined) {
        await wait(delayMs)
      }
      if (thisLoad !== latestLoad) {
        await pending
        return
      }
      if (delayMs !== undefined) {
        await runLoad(thisLoad, laterDelaysMs)
        return
      }
      console.error(error)
      pending = undefined
      store.set({ ...store.getSnapshot(), error, isLoading: false })
    }
  }

  const startLoad = (retryDelaysMs: ReadonlyArray<number>): Promise<void> => {
    latestLoad += 1
    loadedAt = 0
    store.set({ ...store.getSnapshot(), isLoading: true })
    const request = runLoad(latestLoad, retryDelaysMs)
    pending = request
    return request
  }

  const reload = (): Promise<void> => startLoad(RELOAD_RETRY_DELAYS_MS)

  const refresh = async (): Promise<void> => {
    if (Date.now() - loadedAt >= FRESH_MS) {
      await (pending ?? startLoad([]))
    }
  }

  const refreshWhenVisible = (): void => {
    if (document.visibilityState === "visible") {
      void refresh()
    }
  }

  const subscribe = (listener: () => void) => {
    const unsubscribe = store.subscribe(listener)
    listenerCount += 1
    if (listenerCount === 1) {
      document.addEventListener("visibilitychange", refreshWhenVisible)
    }
    return () => {
      unsubscribe()
      listenerCount -= 1
      if (listenerCount === 0) {
        document.removeEventListener("visibilitychange", refreshWhenVisible)
      }
    }
  }

  if (name && storageKey) {
    savedResources.set(name, () => {
      loadedAt = 0
      if (listenerCount > 0) {
        void reload()
      } else {
        latestLoad += 1
        shownLoad = latestLoad
        pending = undefined
        removeStorageItem(storageKey, "sessionStorage")
      }
    })
  }

  return {
    getState: store.getSnapshot,
    subscribe,
    refresh,
    reload,
    retry: () => startLoad([]),
  }
}

export const invalidateResources = (names: ReadonlyArray<string>): void => {
  for (const name of names) {
    savedResources.get(name)?.()
  }
}

export const useResource = <Value>(
  resource: Resource<Value>
): ResourceState<Value> => {
  useEffect(() => {
    void resource.refresh()
  }, [resource])
  return useSyncExternalStore(
    resource.subscribe,
    resource.getState,
    resource.getState
  )
}
