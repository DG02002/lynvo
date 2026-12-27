import { realtimeStatusStore } from "~/lib/realtime/client"

import { libraryStore, refreshLibrary } from "./use-links"
import { createLinksMutations } from "./use-links/mutations"

let mutationChain: Promise<unknown> = Promise.resolve()

const runExclusive = <Result>(
  operation: () => Promise<Result>
): Promise<Result> => {
  const execution = mutationChain.then(operation, operation)
  mutationChain = execution.catch(() => undefined)
  return execution
}

export const libraryActions = createLinksMutations({
  store: libraryStore,
  runExclusive,
  onUnsynced: () => {
    if (realtimeStatusStore.getSnapshot() !== "connected") {
      void refreshLibrary()
    }
  },
})
