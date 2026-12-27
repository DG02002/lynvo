import { useEffect, useSyncExternalStore } from "react"

import {
  readStorageItem,
  removeStorageItem,
  writeStorageItem,
} from "./browser-storage"
import { createExternalStore } from "./external-store"
import { getSessionUser } from "./session-store"

const FRESH_MS = 30_000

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

const readSaved = <Value>(
  key: string,
  _load: () => Promise<Value>
): Value | undefined => {
  const raw = readStorageItem(key, "sessionStorage")
  if (raw === null) {
    return undefined
  }
  try {
    const saved = JSON.parse(raw) as SavedData<Value>
    return saved.owner === getOwner() ? saved.data : undefined
  } catch {
    return undefined
  }
}

export const createResource = <Value>(
  load: () => Promise<Value>,
  name?: string
): Resource<Value> => {
  const storageKey = name && `lynvo-data:${name}`
  const saved = storageKey ? readSaved(storageKey, load) : undefined
  const store = createExternalStore<ResourceState<Value>>(
    saved === undefined ? UNLOADED : { ...UNLOADED, data: saved }
  )
  let loadedAt = 0
  let latestLoad = 0
  let listenerCount = 0
  let pending: Promise<void> | undefined

  const receive = (data: Value): void => {
    const current = store.getSnapshot().data
    const content = JSON.stringify(data)
    const isSame = current !== undefined && JSON.stringify(current) === content
    loadedAt = Date.now()
    store.set({
      data: isSame ? current : data,
      error: undefined,
      isLoading: false,
    })
    if (storageKey && !isSame) {
      writeStorageItem(
        storageKey,
        `{"owner":${JSON.stringify(getOwner())},"data":${content}}`,
        "sessionStorage"
      )
    }
  }

  const reload = (): Promise<void> => {
    latestLoad += 1
    const thisLoad = latestLoad
    store.set({ ...store.getSnapshot(), isLoading: true })
    const receiveLoad = async (): Promise<void> => {
      try {
        const data = await load()
        if (thisLoad === latestLoad) {
          pending = undefined
          receive(data)
        }
      } catch (error) {
        if (thisLoad === latestLoad) {
          pending = undefined
          store.set({ ...store.getSnapshot(), error, isLoading: false })
        }
        throw error
      }
    }
    const request = receiveLoad()
    pending = request
    return request
  }

  const refresh = async (): Promise<void> => {
    if (Date.now() - loadedAt < FRESH_MS) {
      return
    }
    try {
      await (pending ?? reload())
    } catch (error) {
      console.error(error)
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
        void reload().catch(console.error)
      } else {
        latestLoad += 1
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
    retry: () => reload().catch(console.error),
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
