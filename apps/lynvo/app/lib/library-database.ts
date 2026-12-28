import type { LinkFiles, SavedLinkApiRecord } from "~shared/api-contracts"

export const LIBRARY_DATABASE_NAME = "lynvo-library"

const DATABASE_REVISION = 1
const STATE_KEY = "library"

interface StoredState {
  readonly userId: string
  readonly version: number
}

export interface StoredLibrary {
  readonly version: number
  readonly links: ReadonlyArray<SavedLinkApiRecord>
}

interface StoreChange<Value> {
  readonly put: ReadonlyArray<Value>
  readonly remove: ReadonlyArray<string>
}

export interface LibraryChange extends StoredState {
  readonly baseVersion: number | undefined
  readonly links: StoreChange<SavedLinkApiRecord>
  readonly files: StoreChange<LinkFiles>
}

const settle = <Value>(request: IDBRequest): Promise<Value> => {
  const { promise, resolve, reject } = Promise.withResolvers<Value>()
  request.addEventListener("success", () => resolve(request.result as Value))
  request.addEventListener("error", () => reject(request.error))
  return promise
}

const finish = (transaction: IDBTransaction): Promise<void> => {
  const { promise, resolve, reject } = Promise.withResolvers<void>()
  transaction.addEventListener("complete", () => resolve())
  transaction.addEventListener("abort", () => reject(transaction.error))
  return promise
}

let openDatabase: Promise<IDBDatabase> | undefined

const forgetDatabase = (): void => {
  openDatabase = undefined
}

export const closeLibraryDatabase = async (): Promise<void> => {
  const database = openDatabase
  forgetDatabase()
  const connection = await database
  connection?.close()
}

const connect = async (): Promise<IDBDatabase> => {
  const request = indexedDB.open(LIBRARY_DATABASE_NAME, DATABASE_REVISION)
  request.addEventListener("upgradeneeded", () => {
    const database = request.result
    database.createObjectStore("state")
    database.createObjectStore("links", { keyPath: "id" })
    database.createObjectStore("files", { keyPath: "id" })
  })
  const database = await settle<IDBDatabase>(request)
  database.addEventListener("close", forgetDatabase)
  database.addEventListener("versionchange", () => {
    database.close()
    forgetDatabase()
  })
  return database
}

const getDatabase = (): Promise<IDBDatabase> => {
  openDatabase ??= connect().catch((error: unknown) => {
    forgetDatabase()
    throw error
  })
  return openDatabase
}

const readState = (transaction: IDBTransaction) =>
  settle<StoredState | undefined>(
    transaction.objectStore("state").get(STATE_KEY)
  )

export const readStoredLibrary = async (
  userId: string
): Promise<StoredLibrary | undefined> => {
  try {
    const database = await getDatabase()
    const transaction = database.transaction(["state", "links"])
    const [state, links] = await Promise.all([
      readState(transaction),
      settle<Array<SavedLinkApiRecord>>(
        transaction.objectStore("links").getAll()
      ),
    ])
    return state?.userId === userId
      ? { version: state.version, links }
      : undefined
  } catch {
    return undefined
  }
}

export const readStoredFiles = async (
  ids: ReadonlyArray<string>
): Promise<ReadonlyArray<LinkFiles>> => {
  try {
    const database = await getDatabase()
    const store = database.transaction("files").objectStore("files")
    const files = await Promise.all(
      ids.map((id) => settle<LinkFiles | undefined>(store.get(id)))
    )
    return files.filter((entry) => entry !== undefined)
  } catch {
    return []
  }
}

const applyChange = <Value>(
  store: IDBObjectStore,
  { put, remove }: StoreChange<Value>
): void => {
  for (const id of remove) {
    store.delete(id)
  }
  for (const value of put) {
    store.put(value)
  }
}

export const writeLibraryChange = async ({
  userId,
  version,
  baseVersion,
  links,
  files,
}: LibraryChange): Promise<"written" | "outdated" | "unavailable"> => {
  try {
    const database = await getDatabase()
    const transaction = database.transaction(
      ["state", "links", "files"],
      "readwrite"
    )
    const finished = finish(transaction)
    const state = await readState(transaction)
    const isSameLibrary = state?.userId === userId
    const canExtend =
      isSameLibrary && baseVersion !== undefined && state.version >= baseVersion
    if (isSameLibrary && state.version > version) {
      return "outdated"
    }
    if (baseVersion !== undefined && !canExtend) {
      return "outdated"
    }
    if (baseVersion === undefined) {
      transaction.objectStore("links").clear()
      transaction.objectStore("files").clear()
    }
    applyChange(transaction.objectStore("links"), links)
    applyChange(transaction.objectStore("files"), files)
    transaction.objectStore("state").put({ userId, version }, STATE_KEY)
    await finished
    return "written"
  } catch {
    return "unavailable"
  }
}
