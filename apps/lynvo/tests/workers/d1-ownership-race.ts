export interface D1OwnershipReadPause {
  database: D1Database
  waitForRead(originalPromise: Promise<unknown>): Promise<void>
  resume(): void
}

export const createD1OwnershipReadPause = (
  database: D1Database,
  input: {
    queryFragment: string
    rowId: string
    label: string
    readMethod?: "first" | "all"
    bindingIndex?: number
  }
): D1OwnershipReadPause => {
  let readReached!: () => void
  const readReachedPromise = new Promise<void>((resolve) => {
    readReached = resolve
  })
  let resume!: () => void
  const resumePromise = new Promise<void>((resolve) => {
    resume = resolve
  })
  let paused = false
  const prepare = database.prepare.bind(database)
  const pausedDatabase = {
    prepare(query: string): D1PreparedStatement {
      const statement = prepare(query)
      if (!query.includes(input.queryFragment)) {
        return statement
      }
      const decoratedStatement = {
        bind(...values: Array<unknown>) {
          const bound = statement.bind(...values)
          if (values[input.bindingIndex ?? 0] !== input.rowId) {
            return bound
          }
          const pauseRead = async <Result>(
            read: () => Promise<Result>
          ): Promise<Result> => {
            const result = await read()
            if (!paused) {
              paused = true
              readReached()
              await resumePromise
            }
            return result
          }
          return new Proxy(bound, {
            get(target, key) {
              if (key === "all" && input.readMethod === "all") {
                return () => pauseRead(() => target.all())
              }
              if (key === "first" && input.readMethod !== "all") {
                return () => pauseRead(() => target.first())
              }
              throw new Error("Unexpected paused read")
            },
          })
        },
      }
      // SAFETY: the test wrapper only decorates prepare().bind().
      return new Proxy(statement, {
        get(_target, key) {
          if (key === "bind") {
            return decoratedStatement.bind.bind(decoratedStatement)
          }
          throw new Error("Expected bind")
        },
      })
    },
    batch: database.batch.bind(database),
  }
  // SAFETY: public operations under test only use prepare() and batch().
  const pausedD1 = new Proxy(database, {
    get(_target, key) {
      if (key === "prepare") {
        return pausedDatabase.prepare.bind(pausedDatabase)
      }
      if (key === "batch") {
        return pausedDatabase.batch
      }
      throw new Error("Unexpected D1 method")
    },
  })
  return {
    database: pausedD1,
    waitForRead: async (originalPromise: Promise<unknown>): Promise<void> => {
      const outcome = await Promise.race([
        readReachedPromise.then(() => "paused" as const),
        originalPromise.then(
          () => "original-finished" as const,
          () => "original-finished" as const
        ),
      ])
      if (outcome === "original-finished") {
        throw new Error(`${input.label} pause did not observe the read`)
      }
    },
    resume,
  }
}
