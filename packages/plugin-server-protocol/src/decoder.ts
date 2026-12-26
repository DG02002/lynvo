import type { ContractIssue, JsonValue } from "./models.js"

type Decoded<T> = { ok: true; success: T } | { ok: false; issue: ContractIssue }
type Reader<T> = (value: unknown, path: string) => T

class Invalid extends Error {
  static is(value: unknown): value is Invalid {
    return (
      Error.isError(value) && Object.getPrototypeOf(value) === Invalid.prototype
    )
  }

  constructor(
    readonly path: string,
    message: string
  ) {
    super(message)
  }
}

export class Decoder<T> {
  declare readonly Type: T
  constructor(readonly read: Reader<T>) {}
  parse(value: unknown): T {
    return this.read(value, "")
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
    return new Decoder((value, path) => {
      const decoded = this.read(value, path)
      if (!test(decoded)) {
        throw new Invalid(path, message)
      }
      return decoded
    })
  }
  map<U>(change: (value: T) => U): Decoder<U> {
    return new Decoder((value, path) => change(this.read(value, path)))
  }
  fallback(create: () => T): Decoder<T> {
    return new Decoder((value, path) =>
      value === undefined ? create() : this.read(value, path)
    )
  }
}

export const text = new Decoder((value, path) => {
  if (typeof value !== "string") {
    throw new Invalid(path, "Expected a string")
  }
  return value
})
export const nonempty = text.refine(
  (value) => value.length > 0,
  "Expected a nonempty string"
)
export const flag = new Decoder((value, path) => {
  if (typeof value !== "boolean") {
    throw new Invalid(path, "Expected a boolean")
  }
  return value
})
export const numeric = new Decoder((value, path) => {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Invalid(path, "Expected a finite number")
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
export const fields = new Decoder((value, path) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Invalid(path, "Expected an object")
  }
  return value
})
export const integer = numeric.refine(
  Number.isSafeInteger,
  "Expected an integer"
)
export const json = new Decoder((value, path): JsonValue => {
  if (value === undefined || typeof value === "function") {
    throw new Invalid(path, "Expected a JSON value")
  }
  return value as JsonValue
})
export const nullable = <T>(item: Decoder<T>) =>
  new Decoder((value, path) => (value === null ? null : item.read(value, path)))
export const record = <T>(item: Decoder<T>) =>
  new Decoder((value, path): Record<string, T> =>
    Object.fromEntries(
      Object.entries(fields.read(value, path)).map(([key, entry]) => [
        key,
        item.read(entry, child(path, key)),
      ])
    )
  )
export const optional = <T>(item: Decoder<T>) =>
  new Decoder((value, path) =>
    value === undefined ? undefined : item.read(value, path)
  )
export const choices = <const T extends string | boolean | number>(
  values: ReadonlyArray<T>
) =>
  new Decoder((value, path) => {
    const choice = values.find((candidate) => candidate === value)
    if (choice === undefined) {
      throw new Invalid(path, "Unexpected literal")
    }
    return choice
  })
export const literal = <const T extends string | boolean | number>(value: T) =>
  choices([value])
const child = (path: string, name: string | number) =>
  path ? `${path}.${name}` : String(name)
export const list = <T>(item: Decoder<T>) =>
  new Decoder((value, path) => {
    if (!Array.isArray(value)) {
      throw new Invalid(path, "Expected an array")
    }
    return value.map((entry: unknown, index) =>
      item.read(entry, child(path, index))
    )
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
  return new Decoder((value, path) => {
    const source = fields.read(value, path)
    const output: object = {}
    for (const [key, decoder] of entries) {
      const raw: unknown = Object.getOwnPropertyDescriptor(source, key)?.value
      const decoded = decoder.read(raw, child(path, key))
      if (decoded !== undefined) {
        Object.assign(output, { [key]: decoded })
      }
    }
    return output as DecodedFields<S>
  })
}
export const union = <T extends Decoder<unknown>>(
  alternatives: ReadonlyArray<T>
) =>
  new Decoder<Output<T>>((value, path) => {
    for (const alternative of alternatives) {
      try {
        return alternative.read(value, path) as Output<T>
      } catch (error) {
        if (!Invalid.is(error)) {
          throw error
        }
      }
    }
    throw new Invalid(path, "No matching variant")
  })
export const lazy = <T>(resolve: () => Decoder<T>) =>
  new Decoder((value, path) => resolve().read(value, path))
