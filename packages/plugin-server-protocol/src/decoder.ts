import type { ContractIssue, JsonValue } from "./models.js"

type Decoded<T> = { ok: true; success: T } | { ok: false; issue: ContractIssue }
type Reader<T> = (value: unknown) => T

class Invalid extends Error {
  static is(value: unknown): value is Invalid {
    return (
      Error.isError(value) && Object.getPrototypeOf(value) === Invalid.prototype
    )
  }

  path = ""
}

const readChild = <T>(
  item: Decoder<T>,
  value: unknown,
  name: string | number
): T => {
  try {
    return item.read(value)
  } catch (error) {
    if (Invalid.is(error)) {
      error.path = error.path ? `${name}.${error.path}` : String(name)
    }
    throw error
  }
}

export class Decoder<T> {
  declare readonly Type: T
  constructor(readonly read: Reader<T>) {}
  parse(value: unknown): T {
    return this.read(value)
  }
  decode(value: unknown): Decoded<T> {
    try {
      return { ok: true, success: this.parse(value) }
    } catch (error) {
      if (Invalid.is(error)) {
        return {
          ok: false,
          issue: { path: error.path, message: error.message },
        }
      }
      throw error
    }
  }
  refine(test: (value: T) => boolean, message: string): Decoder<T> {
    return new Decoder((value) => {
      const decoded = this.read(value)
      if (!test(decoded)) {
        throw new Invalid(message)
      }
      return decoded
    })
  }
  map<U>(change: (value: T) => U): Decoder<U> {
    return new Decoder((value) => change(this.read(value)))
  }
  fallback(create: () => T): Decoder<T> {
    return new Decoder((value) =>
      value === undefined ? create() : this.read(value)
    )
  }
}

export const text = new Decoder((value) => {
  if (typeof value !== "string") {
    throw new Invalid("Expected a string")
  }
  return value
})
export const nonempty = text.refine(
  (value) => value.length > 0,
  "Expected a nonempty string"
)
export const flag = new Decoder((value) => {
  if (typeof value !== "boolean") {
    throw new Invalid("Expected a boolean")
  }
  return value
})
export const numeric = new Decoder((value) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Invalid("Expected a finite number")
  }
  return value
})
export const positive = numeric.refine(
  (value) => value > 0,
  "Expected a positive number"
)
export const nonnegative = numeric.refine(
  (value) => value >= 0,
  "Expected a nonnegative number"
)
export const multiplier = positive.refine(
  Number.isSafeInteger,
  "Expected a positive integer"
)
export const fields = new Decoder((value) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Invalid("Expected an object")
  }
  return value
})
export const integer = numeric.refine(
  Number.isSafeInteger,
  "Expected an integer"
)
export const json = new Decoder((value): JsonValue => {
  if (value === undefined || typeof value === "function") {
    throw new Invalid("Expected a JSON value")
  }
  return value as JsonValue
})
export const nullable = <T>(item: Decoder<T>) =>
  new Decoder((value) => (value === null ? null : item.read(value)))
export const record = <T>(item: Decoder<T>) =>
  new Decoder((value): Record<string, T> =>
    Object.fromEntries(
      Object.entries(fields.read(value)).map(([key, entry]) => [
        key,
        readChild(item, entry, key),
      ])
    )
  )
export const optional = <T>(item: Decoder<T>) =>
  new Decoder((value) => (value === undefined ? undefined : item.read(value)))
export const choices = <const T extends string | boolean | number>(
  values: ReadonlyArray<T>
) =>
  new Decoder((value) => {
    const choice = values.find((candidate) => candidate === value)
    if (choice === undefined) {
      throw new Invalid("Unexpected literal")
    }
    return choice
  })
export const literal = <const T extends string | boolean | number>(value: T) =>
  choices([value])
export const list = <T>(item: Decoder<T>) =>
  new Decoder((value) => {
    if (!Array.isArray(value)) {
      throw new Invalid("Expected an array")
    }
    return value.map((entry: unknown, index) => readChild(item, entry, index))
  })
export const requiredList = <T>(item: Decoder<T>) =>
  list(item).refine((values) => values.length > 0, "Expected a nonempty array")
type Output<T> = T extends Decoder<infer V> ? V : never
type Shape = Record<string, Decoder<unknown>>
type OptionalKeys<S extends Shape> = {
  [K in keyof S]: undefined extends Output<S[K]> ? K : never
}[keyof S]
export type DecodedFields<S extends Shape> = {
  readonly [K in Exclude<keyof S, OptionalKeys<S>>]: Output<S[K]>
} & {
  readonly [K in OptionalKeys<S>]?: Output<S[K]>
}
export const struct = <S extends Shape>(
  shape: S
): Decoder<DecodedFields<S>> => {
  const entries = Object.entries(shape)
  return new Decoder((value) => {
    const source = fields.read(value) as Partial<Record<string, JsonValue>>
    const output: Partial<Record<string, typeof Decoder.prototype.Type>> = {}
    for (const [key, decoder] of entries) {
      const raw = Object.hasOwn(source, key) ? source[key] : undefined
      const decoded = readChild(decoder, raw, key)
      if (decoded !== undefined) {
        output[key] = decoded
      }
    }
    return output as DecodedFields<S>
  })
}
export const union = <T extends Decoder<unknown>>(
  alternatives: ReadonlyArray<T>
) =>
  new Decoder<Output<T>>((value) => {
    for (const alternative of alternatives) {
      try {
        return alternative.read(value) as Output<T>
      } catch (error) {
        if (!Invalid.is(error)) {
          throw error
        }
      }
    }
    throw new Invalid("No matching variant")
  })
export const lazy = <T>(resolve: () => Decoder<T>) =>
  new Decoder((value) => resolve().read(value))
