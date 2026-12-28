import { runInDurableObject } from "cloudflare:test"
import { exports } from "cloudflare:workers"

import { createAccountTables, writeMeta } from "../../workers/account-schema"
import { AccountStore } from "../../workers/account-store"
import type { SyncDelta } from "../../workers/account-store"
import { Library } from "../../workers/library"
import { prepareLinkStorage } from "../../workers/link-storage"

export const openLibrary = async <Result>(
  run: (context: {
    library: Library
    store: AccountStore
    clock: { now: number }
    deltas: Array<SyncDelta>
    storage: DurableObjectStorage
  }) => Result
) => {
  const name = `library-${crypto.randomUUID()}`
  const stub = exports.UserRealtimeRoom.getByName(name)
  return await runInDurableObject(stub, async (_instance, state) => {
    createAccountTables(state.storage.sql)
    writeMeta(state.storage.sql, "user_id", name)
    prepareLinkStorage(state.storage)
    writeMeta(state.storage.sql, "data_version", 1)
    const clock = { now: 1_800_000_000_000 }
    const deltas: Array<SyncDelta> = []
    const store = new AccountStore(
      state.storage,
      () => clock.now,
      (delta) => deltas.push(delta)
    )
    const result = run({
      library: new Library(store),
      store,
      clock,
      deltas,
      storage: state.storage,
    })
    await state.storage.deleteAll()
    return result
  })
}
