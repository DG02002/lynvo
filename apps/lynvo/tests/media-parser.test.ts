import { expect, it } from "vitest"
import { parseMediaFilename } from "~shared/media-filename-parser"

import { readFixtures, toPlainJson } from "./support/fixtures"

interface ParserFixture {
  readonly name: string
  readonly args: Parameters<typeof parseMediaFilename>
  readonly result: object | null
}

it.each(readFixtures<ParserFixture>("media-filenames"))(
  "$name: $args.0",
  ({ args, result }) => {
    expect(toPlainJson(parseMediaFilename(...args))).toEqual(result)
  }
)
