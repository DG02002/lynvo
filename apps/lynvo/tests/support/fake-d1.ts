interface FakeD1Outcome {
  readonly row?: object | null
  readonly rows?: Array<object>
  readonly error?: Error
}

export type FakeD1QueryHandler = (
  sql: string,
  args: Array<unknown>
) => FakeD1Outcome | undefined

const builtInHandler = (sql: string): FakeD1Outcome => {
  if (sql.includes("data_version = data_version + 1")) {
    return { rows: [{ data_version: 2 }] }
  }
  if (sql.includes("SELECT data_version FROM users")) {
    return { row: { data_version: 1 } }
  }
  if (sql.includes("INSERT INTO usage_counters")) {
    return { rows: [{ used: 1 }] }
  }
  return { rows: [] }
}

function unsupported(): never {
  throw new Error("Unexpected D1 operation")
}

class FixtureStatement implements D1PreparedStatement {
  constructor(
    private readonly lookup: (args: Array<unknown>) => FakeD1Outcome,
    private readonly args: Array<unknown> = []
  ) {}
  bind(...args: Array<unknown>) {
    return new FixtureStatement(this.lookup, args)
  }
  private read() {
    const result = this.lookup(this.args)
    if (result.error) {
      throw result.error
    }
    return result
  }
  async first<T>(column?: string): Promise<T | null> {
    const { row } = this.read()
    if (!row) {
      return null
    }
    if (column) {
      const entry = Object.entries(row).find(([name]) => name === column)
      return (entry?.[1] ?? null) as T | null
    }
    return row as T
  }
  async run<T>(): Promise<D1Result<T>> {
    const rows = this.read().rows ?? []
    return {
      success: true,
      results: rows as Array<T>,
      meta: {
        changes: rows.length,
        duration: 0,
        size_after: 0,
        rows_read: 0,
        rows_written: rows.length,
        last_row_id: 0,
        changed_db: rows.length > 0,
      },
    }
  }
  all<T>() {
    return this.run<T>()
  }
  raw = unsupported
}

class FixtureDatabase implements D1Database {
  constructor(private readonly handler: FakeD1QueryHandler) {}
  prepare(sql: string) {
    return new FixtureStatement(
      (args) => this.handler(sql, args) ?? builtInHandler(sql)
    )
  }
  batch<T>(
    statements: Array<D1PreparedStatement>
  ): Promise<Array<D1Result<T>>> {
    return Array.fromAsync(statements, (statement) => statement.run<T>())
  }
  exec = unsupported
  withSession = unsupported
  dump = unsupported
}

export const createFakeD1Database = (handler: FakeD1QueryHandler): D1Database =>
  new FixtureDatabase(handler)
