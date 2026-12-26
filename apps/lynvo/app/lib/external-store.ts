import { useSyncExternalStore } from "react"

export interface ExternalStore<State> {
  readonly getSnapshot: () => State
  readonly subscribe: (listener: () => void) => () => void
  readonly set: (next: State) => void
}

export const createExternalStore = <State>(
  initial: State
): ExternalStore<State> => {
  let state = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    set: (next) => {
      if (Object.is(state, next)) {
        return
      }
      state = next
      for (const listener of listeners) {
        listener()
      }
    },
  }
}

export const useExternalStore = <State>(store: ExternalStore<State>): State =>
  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
