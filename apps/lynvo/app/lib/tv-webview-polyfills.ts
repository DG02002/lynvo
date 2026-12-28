interface PolyfillTarget {
  readonly owner: object
  readonly name: string
  readonly value: unknown
}

const groupInto = <Key, Value>(
  items: Iterable<Value>,
  readKey: (value: Value, index: number) => Key
): Map<Key, Array<Value>> => {
  const groups = new Map<Key, Array<Value>>()
  let index = 0
  for (const item of items) {
    const key = readKey(item, index)
    index += 1
    const group = groups.get(key)
    if (group) {
      group.push(item)
    } else {
      groups.set(key, [item])
    }
  }
  return groups
}

const groupIntoObject = <Value>(
  items: Iterable<Value>,
  readKey: (value: Value, index: number) => PropertyKey
) => Object.fromEntries(groupInto(items, readKey))

const anySignal = (signals: Iterable<AbortSignal>): AbortSignal => {
  const controller = new AbortController()
  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason)
      return controller.signal
    }
    signal.addEventListener("abort", () => controller.abort(signal.reason), {
      once: true,
      signal: controller.signal,
    })
  }
  return controller.signal
}

function withResolvers<Value>(this: PromiseConstructor) {
  let settle: Pick<PromiseWithResolvers<Value>, "resolve" | "reject"> = {
    resolve: () => undefined,
    reject: () => undefined,
  }
  const promise = new this<Value>((resolve, reject) => {
    settle = { resolve, reject }
  })
  return { promise, ...settle }
}

const canParse = (url: string | URL, base?: string | URL): boolean => {
  try {
    return Boolean(new URL(url, base))
  } catch {
    return false
  }
}

function toSorted<Value>(
  this: ReadonlyArray<Value>,
  compare?: (left: Value, right: Value) => number
) {
  const copy = [...this]
  copy.sort(compare)
  return copy
}

function toReversed<Value>(this: ReadonlyArray<Value>) {
  const copy = [...this]
  copy.reverse()
  return copy
}

function withValue<Value>(
  this: ReadonlyArray<Value>,
  index: number,
  value: Value
) {
  const copy = [...this]
  const position = index < 0 ? copy.length + index : index
  if (position < 0 || position >= copy.length) {
    throw new RangeError("Invalid index")
  }
  copy[position] = value
  return copy
}

const targets: ReadonlyArray<PolyfillTarget> = [
  { owner: Object, name: "groupBy", value: groupIntoObject },
  { owner: Map, name: "groupBy", value: groupInto },
  { owner: AbortSignal, name: "any", value: anySignal },
  { owner: Promise, name: "withResolvers", value: withResolvers },
  { owner: URL, name: "canParse", value: canParse },
  { owner: Array.prototype, name: "toSorted", value: toSorted },
  { owner: Array.prototype, name: "toReversed", value: toReversed },
  { owner: Array.prototype, name: "with", value: withValue },
]

export const installPolyfills = (): void => {
  for (const { owner, name, value } of targets) {
    if (!(name in owner)) {
      Object.defineProperty(owner, name, {
        value,
        configurable: true,
        writable: true,
      })
    }
  }
}
