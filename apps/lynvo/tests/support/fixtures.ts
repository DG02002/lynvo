import { readFileSync } from "node:fs"

import type { JsonValue } from "@dg02002/lynvo-plugin-server-protocol"

export const readFixtures = <Fixture>(name: string): Array<Fixture> =>
  readFileSync(new URL(`../fixtures/${name}.jsonl`, import.meta.url), "utf8")
    .trim()
    .split("\n")
    // SAFETY: each suite names the shape of its own checked-in fixture file.
    .map((line) => JSON.parse(line) as Fixture)

export const toPlainJson = (value: unknown): JsonValue => {
  const text = JSON.stringify(value ?? null)
  // SAFETY: JSON.parse of JSON.stringify output is always a JSON value.
  return JSON.parse(text) as JsonValue
}
